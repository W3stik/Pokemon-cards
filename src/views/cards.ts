// Moje karty: skutečné karty hráče s cenami. Karty jsou ze všech anglických sad (seznam ze
// skeneru, src/scan/db.ts), ceny živě z TCGdex (src/scan/cardInfo.ts).
//   #/cards            všechny karty, hodnota a pohyb cen
//   #/cards/sets       sady, ze kterých hráč něco má
//   #/cards/<sada>     jedna sada s místy na chybějící karty (views/real/sets.ts)
//   #/cards/add[:…]    ruční přidání (views/real/add.ts)
import { t } from "../i18n";
import { formatEur, formatUsd, sortValue, variantPrice } from "../prices";
import { cachedInfo } from "../scan/cardInfo";
import { loadScanIndex, type ScanIndex } from "../scan/db";
import { ownedReal, type RealCard, realValue } from "../scan/realSets";
import { subscribe } from "../store";
import { h } from "../ui/dom";
import { icon } from "../ui/icons";
import { segment } from "../ui/kit";
import { emptyState } from "../ui/parts";
import { renderAdd } from "./real/add";
import { openRealCard } from "./real/detail";
import { priceLoader } from "./real/loader";
import { movementBlock } from "./real/movement";
import { renderRealSet, setList } from "./real/sets";
import { mainVariant, tileGrid } from "./real/tile";

type Sort = "set" | "name" | "price" | "count";
type Tab = "cards" | "sets";

/** Hledání a řazení přežijí odskok do sady nebo k ručnímu přidání. */
let query = "";
let sort: Sort = "set";
/** Obrazovku vyměnil přepínač: označení klávesnicí má zůstat na něm. */
let switched = false;

const addLink = () => h("a", { class: "btn", href: "#/cards/add" }, icon("plus"), t.realSets.addByHand);

/** Hodnota sbírky na jednom řádku, pod ní počty a druhá měna. */
function totalLine() {
  const value = h("p", { class: "real-total t-hero" }, "…");
  const note = h("p", { class: "t-note" });
  const show = (cards: RealCard[], loading: boolean) => {
    const pieces = cards.reduce((n, o) => n + o.total, 0);
    const counts = t.cards.owned(cards.length, pieces);
    const sum = realValue(cards);
    const none = sum.eur === undefined && sum.usd === undefined;
    // částka, která ještě poroste, je tlumená
    value.classList.toggle("is-partial", loading && cards.some((o) => !cachedInfo(o.id)));
    value.textContent = sum.eur !== undefined ? formatEur(sum.eur) : sum.usd !== undefined ? formatUsd(sum.usd) : loading ? "…" : t.common.cards(cards.length);
    note.textContent = none && !loading ? `${t.cards.pieces(pieces)}, ${t.prices.unavailable}` : sum.eur !== undefined && sum.usd !== undefined ? `${counts}, TCGplayer ${formatUsd(sum.usd)}` : counts;
  };
  return { el: h("div", null, value, note), show };
}

/** Nejnovější sady napřed, v sadě podle čísla (pořadí seznamu skeneru). */
function sortCards(list: RealCard[], order: Map<string, number>): RealCard[] {
  const name = (o: RealCard) => o.card?.name ?? o.id;
  const price = (o: RealCard) => sortValue(variantPrice(cachedInfo(o.id)?.price, mainVariant(o)));
  const place = (o: RealCard) => order.get(o.id) ?? -1;
  const bySet = (a: RealCard, b: RealCard) => (b.card?.year ?? 0) - (a.card?.year ?? 0) || place(a) - place(b);
  const compare: Record<Sort, (a: RealCard, b: RealCard) => number> = {
    set: bySet,
    name: (a, b) => name(a).localeCompare(name(b)) || bySet(a, b),
    price: (a, b) => price(b) - price(a) || bySet(a, b),
    count: (a, b) => b.total - a.total || bySet(a, b),
  };
  return list.sort(compare[sort]);
}

/** Všechny karty: hledání, řazení a mřížka. */
function cardList(index: ScanIndex, onopen: (id: string) => void) {
  const order = new Map(index.cards.map((c, i) => [c.id, i]));
  const grid = tileGrid(() => ({ line: "set", onopen }));
  const none = h("div");
  const search = h("input", { type: "search", value: query, placeholder: t.album.searchPlaceholder, "aria-label": t.album.search });
  const select = h(
    "select",
    { "aria-label": t.album.sort },
    ...(
      [
        ["set", t.cards.sortBy.set],
        ["name", t.cards.sortBy.name],
        ["price", t.cards.sortBy.price],
        ["count", t.cards.sortBy.count],
      ] as [Sort, string][]
    ).map(([value, label]) => h("option", { value }, label)),
  );
  select.value = sort;
  const show = (owned: RealCard[]) => {
    const q = query.trim().toLowerCase();
    const list = owned.filter((o) => !q || `${o.card?.name ?? o.id} ${o.card?.setName ?? ""} ${o.card?.number ?? ""}`.toLowerCase().includes(q));
    grid.show(sortCards(list, order));
    none.replaceChildren(...(list.length ? [] : [emptyState("search", t.album.noMatch)]));
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  search.addEventListener("input", () => {
    query = search.value;
    clearTimeout(timer);
    timer = setTimeout(() => search.isConnected && show(ownedReal(index)), 160);
  });
  select.addEventListener("change", () => {
    sort = select.value as Sort;
    show(ownedReal(index));
  });
  const el = h(
    "div",
    null,
    h("div", { class: "real-tools" }, h("label", { class: "field" }, h("span", { class: "visually-hidden" }, t.album.search), search), h("label", { class: "field" }, h("span", { class: "visually-hidden" }, t.album.sort), select)),
    grid.el,
    none,
  );
  return { el, update: show };
}

function renderOverview(root: HTMLElement, index: ScanIndex, tab: Tab) {
  const open = (id: string) => openRealCard(index, id);
  root.append(h("h1", { class: "visually-hidden" }, t.cards.title));
  if (ownedReal(index).length === 0) {
    root.append(
      emptyState("cards", t.cards.empty, h("div", { class: "real-actions" }, h("a", { class: "btn btn--primary", href: "#/scan" }, icon("scan"), t.cards.scan), addLink())),
    );
    const off = subscribe(() => {
      if (!root.isConnected) return off();
      // první karta přišla odjinud (synchronizace, druhé okno)
      if (ownedReal(index).length) {
        off();
        root.replaceChildren();
        renderOverview(root, index, tab);
      }
    });
    return;
  }

  const total = totalLine();
  const move = tab === "cards" ? movementBlock(open, () => loader.retry()) : null;
  const list = tab === "cards" ? cardList(index, open) : setList(index);
  const update = () => {
    const owned = ownedReal(index);
    const progress = loader.progress();
    total.show(owned, progress.done < progress.total);
    move?.show(owned, progress);
    list.update(owned);
  };
  const loader = priceLoader(() => root.isConnected, update);
  const tabs = segment<Tab>(
    t.realSets.view,
    [
      { value: "cards", label: t.realSets.cards },
      { value: "sets", label: t.realSets.sets },
    ],
    tab,
    (next) => {
      switched = true;
      // přepnutí není nová stránka, Zpět vede pryč z Mých karet
      location.replace(next === "sets" ? "#/cards/sets" : "#/cards");
    },
  );

  root.classList.add("real");
  root.append(
    h("section", { class: "real__side" }, total.el, h("div", { class: "real-switch" }, tabs, addLink()), move ? move.el : h("p", { class: "t-note real-known" }, t.realSets.knownNote)),
    h("div", { class: "real__main" }, list.el),
  );
  if (switched) tabs.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  switched = false;

  const load = () => loader.load(ownedReal(index).map((o) => o.id));
  load();
  update();
  const off = subscribe(() => {
    if (!root.isConnected) return off();
    if (ownedReal(index).length === 0) {
      off();
      root.replaceChildren();
      root.classList.remove("real");
      return renderOverview(root, index, tab);
    }
    load();
    update();
  });
}

export async function renderCards(root: HTMLElement, arg?: string) {
  const wait = h("p", { class: "real-wait t-note", role: "status" }, t.cards.loading);
  root.append(wait);
  const index = await loadScanIndex();
  if (!root.isConnected) return;
  wait.remove();
  if (arg === "add" || arg?.startsWith("add:")) return renderAdd(root, index, arg.slice(4));
  if (arg && arg !== "sets") return renderRealSet(root, index, arg);
  renderOverview(root, index, arg === "sets" ? "sets" : "cards");
}
