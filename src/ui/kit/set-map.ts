// Mapa sady: celý seznam karet v malém. Sloupec je pět čísel pod sebou, dílek jedna karta,
// tmavá díra chybí. Je to obrázek, ne tlačítko: nemá plochu, rámeček ani reakci na dotyk.
import { loadCards, setOfCard } from "../../data";
import { t } from "../../i18n";
import { getState } from "../../store";
import type { SetInfo } from "../../types";
import { h } from "../dom";

export interface MapState {
  /** Pořadí karet v seznamu sady (od 1), které hráč má. */
  owned: ReadonlySet<number>;
  /** Právě přidané: větší dílek ve výrazné barvě. */
  fresh?: ReadonlySet<number>;
}

// Míry v kresbě: rozteč sloupců 10, dílek má poměr stran karty.
const PITCH = 10;
const W = 7.4;
const H = (W * 88) / 63;
const ROW = H + PITCH - W;
const DEFAULT_ROWS = 5;
/** Mezera mezi základní sadou a kartami navíc (tajné, galerie). */
const GAP = 0.7;

/**
 * Mapa sady. Rozteč sloupců dává CSS proměnná `--pitch` (výchozí 6px), takže délka mapy
 * ukazuje i velikost sady; do užšího místa se zmenší. Do seznamů sad patří `progress`:
 * víc map pod sebou se čte jako šum. `rows` = počet řad (master set jich má víc).
 */
export function setMap(set: Pick<SetInfo, "total" | "printedTotal">, state: MapState = { owned: new Set() }, { rows: ROWS = DEFAULT_ROWS } = {}) {
  const base = Math.min(set.printedTotal, set.total);
  const baseCols = Math.ceil(base / ROWS);
  const cols = set.total > base ? baseCols + GAP + Math.ceil((set.total - base) / ROWS) : baseCols;
  const box = h("template");
  box.innerHTML =
    `<svg class="set-map" style="--cols: ${cols}" viewBox="-1 -1 ${(cols * PITCH - PITCH + W + 2).toFixed(1)} ${(ROWS * ROW - PITCH + W + 2).toFixed(1)}" role="img">` +
    `<path class="set-map__hole"/><path class="set-map__owned"/><path class="set-map__fresh"/></svg>`;
  const el = box.content.firstElementChild as SVGSVGElement;
  const [hole, owned, fresh] = el.children;

  const tile = (n: number, grow: number) => {
    const i = n <= base ? n - 1 : n - base - 1;
    const x = (Math.floor(i / ROWS) + (n <= base ? 0 : baseCols + GAP)) * PITCH - grow;
    const y = (i % ROWS) * ROW - grow;
    return `M${x.toFixed(1)} ${y.toFixed(1)}h${(W + 2 * grow).toFixed(1)}v${(H + 2 * grow).toFixed(1)}h${(-W - 2 * grow).toFixed(1)}Z`;
  };
  const update = (next: MapState) => {
    let [a, b, c] = ["", "", ""];
    for (let n = 1; n <= set.total; n++) {
      if (next.fresh?.has(n)) c += tile(n, 1);
      else if (next.owned.has(n)) b += tile(n, 0);
      else a += tile(n, 0);
    }
    hole.setAttribute("d", a);
    owned.setAttribute("d", b);
    fresh.setAttribute("d", c);
    const count = new Set([...next.owned, ...(next.fresh ?? [])]).size;
    el.setAttribute("aria-label", t.kit.setMap(count, set.total, next.fresh?.size ?? 0));
  };
  update(state);
  return { el, update };
}

/** Id všech karet sbírky bez ohledu na provedení. */
const ownedIds = () => new Set(Object.keys(getState().collection).map((key) => key.slice(0, key.lastIndexOf("|"))));

/** Kolik různých karet z každé sady hráč má. */
export function ownedCounts(sets: SetInfo[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const id of ownedIds()) {
    const set = setOfCard(id, sets);
    if (set) counts.set(set.id, (counts.get(set.id) ?? 0) + 1);
  }
  return counts;
}

/** Pořadí karet s daným id v seznamu sady (id podsad neobsahují číslo v pořadí, proto soubor sady). */
export async function positions(setId: string, has: (cardId: string) => boolean): Promise<Set<number>> {
  const found = new Set<number>();
  (await loadCards(setId)).forEach((card, i) => {
    if (has(card.id)) found.add(i + 1);
  });
  return found;
}

/** Pořadí karet sady, které hráč má ve sbírce. */
export function ownedPositions(setId: string): Promise<Set<number>> {
  const ids = ownedIds();
  return positions(setId, (id) => ids.has(id));
}
