// Moje karty po sadách: seznam sad, ze kterých hráč něco má, a jedna sada s dírami na chybějící karty.
import { loadSets } from "../../data";
import { t } from "../../i18n";
import { type PriceTotal, sortValue, variantPrice } from "../../prices";
import { cachedInfo } from "../../scan/cardInfo";
import type { ScanIndex } from "../../scan/db";
import { bundledPrices, missingCards, missingText, ownedReal, type RealCard, type RealSet, realSetCards, realSets, realValue } from "../../scan/realSets";
import { subscribe } from "../../store";
import { h, toast } from "../../ui/dom";
import { icon } from "../../ui/icons";
import { score, segment, setMap } from "../../ui/kit";
import { backLink, emptyState } from "../../ui/parts";
import { setTheme } from "../../ui/theme";
import { openRealCard } from "./detail";
import { byNumber, onePrice } from "./format";
import { priceLoader } from "./loader";
import { mainVariant, realArt, tileGrid } from "./tile";

/** Hodnota sady; bez ceny prázdná. */
const valueText = (total: PriceTotal) => onePrice(total);

/** Pořadí karet sady, které hráč má (pro mapu), stejné jako v mřížce sady. */
const ownedPlaces = (cards: RealCard[]) => new Set(cards.flatMap((c, i) => (c.total > 0 ? [i + 1] : [])));

/** Na řádek sady patří karta, která z ní má největší cenu (bez cen ta první). */
const topCard = (cards: RealCard[]) => {
  const price = (o: RealCard) => sortValue(variantPrice(cachedInfo(o.id)?.price, mainVariant(o)));
  return cards.filter((c) => c.total > 0).reduce((a, b) => (price(b) > price(a) ? b : a));
};

/** Seznam sad od nejnovější. `update` doplní hodnoty, když se načtou ceny. */
export function setList(index: ScanIndex) {
  const el = h("div");
  const values = new Map<string, HTMLElement>();
  const row = (set: RealSet) => {
    const cards = realSetCards(index, set.id).sort(byNumber);
    const top = topCard(cards);
    const value = h("span", { class: "t-fig" }, valueText(set.value));
    values.set(set.id, value);
    return h(
      "li",
      { class: "real-set", "data-set": set.id },
      h("div", { class: "real-set__card", "aria-hidden": "true" }, realArt(top.card!, mainVariant(top))),
      h("div", { class: "real-set__name" }, h("h3", null, h("a", { href: `#/cards/${set.id}` }, set.name)), score(set.owned, set.known)),
      h("div", { class: "real-set__value" }, value, h("span", { class: "t-note" }, t.cards.pieces(set.copies))),
      setMap({ total: set.known, printedTotal: set.known }, { owned: ownedPlaces(cards) }, { rows: 3 }).el,
    );
  };
  const sets = realSets(index);
  if (sets.length === 0) el.append(emptyState("cards", t.realSets.empty));
  else el.append(h("ul", { class: "real-sets" }, ...sets.map(row)));
  const update = () => {
    for (const set of realSets(index)) values.get(set.id)?.replaceChildren(valueText(set.value));
  };
  return { el, update };
}

/** Zkopíruje text; bez schránky (starší prohlížeč, zakázaný přístup) přes dočasné pole. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = h("textarea", { class: "visually-hidden", readonly: true });
    const focused = document.activeElement as HTMLElement | null;
    area.value = text;
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    focused?.focus();
    return ok;
  }
}

type Show = "all" | "owned" | "missing";

/** Jedna sada (`#/cards/<id sady>`). */
export async function renderRealSet(root: HTMLElement, index: ScanIndex, setId: string) {
  const info = index.file.sets.find((s) => s.id === setId);
  root.append(backLink("#/cards/sets", t.realSets.sets));
  if (!info) {
    root.append(emptyState("search", t.common.unknownSet));
    return;
  }
  // sada, která je i ve hře, má stejné barvy jako tam; ostatní zůstanou neutrální
  void loadSets()
    .then((sets) => sets.find((s) => s.name.toLowerCase() === info.name.toLowerCase()))
    .then((game) => game && root.isConnected && setTheme(game.id))
    .catch(() => undefined);

  let show: Show = "all";
  let cards: RealCard[] = [];
  const known = info.cards.length;
  const scoreBox = h("div", { class: "real-head__score" });
  const value = h("span", { class: "t-fig" });
  const pieces = h("span", { class: "t-note" });
  const map = setMap({ total: known, printedTotal: known });
  const open = (id: string) => openRealCard(index, id);
  const prices = await bundledPrices(index, setId).catch(() => ({}) as Awaited<ReturnType<typeof bundledPrices>>);
  if (!root.isConnected) return;
  const grid = tileGrid((o) => ({ line: "name", onopen: open, price: prices[o.id] }));

  const copy = h("button", { class: "btn", type: "button", onclick: async () => toast((await copyText(missingText(cards))) ? t.realSets.copied : t.realSets.copyFailed) }, t.realSets.copyMissing);
  const complete = h("p", { class: "real-complete t-name" }, t.realSets.complete);
  const none = h("div");
  const filter = segment<Show>(
    t.album.show,
    [
      { value: "all", label: t.realSets.all },
      { value: "owned", label: t.realSets.onlyOwned },
      { value: "missing", label: t.realSets.onlyMissing },
    ],
    show,
    (next) => {
      show = next;
      render();
    },
  );

  const render = () => {
    cards = realSetCards(index, setId).sort(byNumber);
    const owned = cards.filter((c) => c.total > 0);
    const missing = missingCards(cards).length;
    scoreBox.replaceChildren(score(owned.length, known));
    value.textContent = valueText(realValue(owned));
    pieces.textContent = t.cards.pieces(owned.reduce((n, c) => n + c.total, 0));
    map.update({ owned: ownedPlaces(cards) });
    copy.hidden = missing === 0;
    complete.hidden = missing > 0;
    const list = show === "all" ? cards : show === "owned" ? owned : missingCards(cards);
    grid.show(list);
    none.replaceChildren(...(list.length ? [] : [emptyState("search", show === "missing" ? t.realSets.nothingMissing : t.realSets.noneOwned)]));
  };
  const loader = priceLoader(() => root.isConnected, render);
  const loadOwned = () => loader.load(ownedReal(index).flatMap((o) => (o.card?.setId === setId ? [o.id] : [])));

  root.classList.add("real");
  root.append(
    h(
      "section",
      { class: "real__side" },
      h("h1", null, info.name),
      h("div", { class: "real-head" }, scoreBox, h("div", { class: "real-head__value" }, value, pieces)),
      map.el,
      h("p", { class: "t-note" }, t.realSets.knownNote),
      complete,
      h("div", { class: "real-actions" }, h("a", { class: "btn", href: `#/cards/add:${setId}` }, icon("plus"), t.realSets.addByHand), copy),
    ),
    h("div", { class: "real__main" }, h("div", { class: "real-filter" }, filter), grid.el, none),
  );
  render();
  loadOwned();
  const off = subscribe(() => {
    if (!root.isConnected) return off();
    render();
    loadOwned();
  });
}
