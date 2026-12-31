// Vitrína: stránka 3 × 3 s oblíbenými kartami ze hry i skutečnými. Uložená jsou jen id
// (GameState.showcase, změny přes setShowcase / moveShowcase / removeShowcase ve store.ts);
// tady se k nim dohledají karty pro zobrazení.
import { loadCards, loadSets, setOfCard } from "./data";
import { loadScanIndex, type ScanCard } from "./scan/db";
import { collectionKey, getState, SHOWCASE_SLOTS, type ShowcaseCard, type ShowcaseSource } from "./store";
import type { Card, SetInfo } from "./types";

export type ShowcaseItem = ShowcaseCard & {
  name: string;
  setName: string;
  /** Karta ze hry a její sada (`from` = „game“). */
  card?: Card;
  set?: SetInfo;
  /** Skutečná karta (`from` = „real“). */
  real?: ScanCard;
};

/** Dohledá karty; ty, které data neznají, vynechá (null). */
async function resolve(refs: ShowcaseCard[]): Promise<(ShowcaseItem | null)[]> {
  const sets = await loadSets();
  const gameSets = new Set(refs.flatMap((r) => (r.from === "game" ? (setOfCard(r.id, sets)?.id ?? []) : [])));
  const [lists, index] = await Promise.all([
    Promise.all([...gameSets].map((id) => loadCards(id))),
    refs.some((r) => r.from === "real") ? loadScanIndex() : null,
  ]);
  const cards = new Map(lists.flat().map((c) => [c.id, c]));
  return refs.map(({ from, id, variant }) => {
    const ref = { from, id, variant };
    if (from === "real") {
      const real = index?.byId.get(id);
      return real ? { ...ref, name: real.name, setName: real.setName, real } : null;
    }
    const card = cards.get(id);
    const set = setOfCard(id, sets);
    return card && set ? { ...ref, name: card.name, setName: set.name, card, set } : null;
  });
}

/** Devět míst vitríny v pořadí; null = prázdné místo. */
export async function loadShowcase(): Promise<(ShowcaseItem | null)[]> {
  const slots = getState().showcase;
  const items = await resolve(slots);
  const page: (ShowcaseItem | null)[] = Array(SHOWCASE_SLOTS).fill(null);
  slots.forEach((s, i) => (page[s.slot] = items[i]));
  return page;
}

/** Karta na stojanu; null = prázdný, nebo kartu data neznají. */
export async function loadStand(): Promise<ShowcaseItem | null> {
  const { stand } = getState();
  return stand ? (await resolve([stand]))[0] : null;
}

/** Karty, které jde vystavit, podle jména: všechny, co hráč má; na stránku (`page`) jen ty, které na ní ještě nejsou. */
export async function showcaseChoices(from: ShowcaseSource, page = true): Promise<ShowcaseItem[]> {
  const { showcase, collection, real } = getState();
  const shown = new Set((page ? showcase : []).filter((c) => c.from === from).map((c) => collectionKey(c.id, c.variant)));
  const refs = Object.keys(from === "game" ? collection : real)
    .filter((key) => !shown.has(key))
    .map((key): ShowcaseCard => {
      const cut = key.lastIndexOf("|");
      return { from, id: key.slice(0, cut), variant: key.slice(cut + 1) as ShowcaseCard["variant"] };
    });
  return (await resolve(refs)).filter((i) => i !== null).sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
}
