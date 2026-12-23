// Album (#/album): seznam všech sad podle éry a album jedné sady (#/album/:setId), kde má
// každá karta své číslo a místo. Co chybí, je díra s číslem.
import { cardNumber, loadCards, loadSets, setIdOfCard, setOfCard } from "../data";
import { t } from "../i18n";
import { RARITIES, rarityInfo } from "../odds";
import { addPrice, type CardPrice, formatEur, formatUsd, loadSetPrices, type PriceTotal, sortValue, variantPrice } from "../prices";
import { loadShowcase } from "../showcase";
import { countsFor, getState, SHOWCASE_SLOTS } from "../store";
import type { Card, SetInfo, Variant } from "../types";
import { h } from "../ui/dom";
import { eraSection, groupBySeries } from "../ui/eras";
import { cardEl, enableTilt } from "../ui/holo";
import { cardTile, filterButton, isLarge, numberSlot, score, setMap } from "../ui/kit";
import { emptyState, titleRow } from "../ui/parts";
import { setTheme } from "../ui/theme";
import { openCardModal } from "./cardModal";
import { showcaseImage } from "./showcase";

type Filter = "all" | "owned" | "missing" | "dupes";
type Sort = "number" | "rarity" | "name" | "price" | "count";

interface Prefs {
  filter: Filter;
  sort: Sort;
  rarity: string;
}

const PREFS_KEY = "pokemon-packs:album-prefs";
const defaultPrefs: Prefs = { filter: "all", sort: "number", rarity: "" };

function loadPrefs(): Prefs {
  try {
    return { ...defaultPrefs, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") };
  } catch {
    return { ...defaultPrefs };
  }
}

function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // nevadí
  }
}

interface Owned {
  card: Card;
  counts: Partial<Record<Variant, number>>;
  total: number;
}

function ownedOf(cards: Card[]): Owned[] {
  return cards.map((card) => {
    const counts = countsFor(card.id);
    const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);
    return { card, counts, total };
  });
}

/** Hodnota všech vlastněných kusů (včetně duplikátů). */
function collectionValue(owned: Owned[], prices: Record<string, CardPrice>): PriceTotal {
  const total: PriceTotal = {};
  for (const o of owned) {
    for (const [variant, n] of Object.entries(o.counts) as [Variant, number][]) {
      addPrice(total, variantPrice(prices[o.card.id], variant), n);
    }
  }
  return total;
}

/** Provedení, které ukazuje dlaždice v albu (reverse / vzorované holo má přednost před normálním); podle něj i cena. */
const shownVariant = (o: Owned): Variant => (Object.keys(o.counts) as Variant[]).find((v) => v !== "normal") ?? "normal";

/** Částka jedním číslem: eura, a když je žádná karta nemá, dolary. */
const oneValue = ({ eur, usd }: PriceTotal) => (eur !== undefined ? formatEur(eur) : usd !== undefined ? formatUsd(usd) : "");

const priceIds = (cards: Card[]) => [...new Set(cards.map((c) => setIdOfCard(c.id)))];

// --- Přehled všech sad -----------------------------------------------------
// Skóre sad se počítá jen ze sbírky (klíče „id karty|provedení“) a počtů karet v sets.json.
// Seznam karet sady (mapa, nejvzácnější karta) se načte, až když je její éra rozbalená.

interface SetSummary {
  set: SetInfo;
  unique: number;
}

function summarize(sets: SetInfo[]) {
  const unique = new Map<string, number>();
  const entries: { id: string; variant: Variant; n: number }[] = [];
  const seen = new Set<string>();
  for (const [key, n] of Object.entries(getState().collection)) {
    const cut = key.lastIndexOf("|");
    const id = key.slice(0, cut);
    entries.push({ id, variant: key.slice(cut + 1) as Variant, n });
    if (seen.has(id)) continue;
    seen.add(id);
    const set = setOfCard(id, sets);
    if (set) unique.set(set.id, (unique.get(set.id) ?? 0) + 1);
  }
  const perSet = sets.map((set): SetSummary => ({ set, unique: unique.get(set.id) ?? 0 }));
  return { perSet, entries };
}

/** Řádek sady: nejvzácnější karta, kterou z ní hráč má, jméno, skóre a mapa. */
function setRow({ set, unique }: SetSummary): HTMLElement {
  const map = setMap(set, undefined, { rows: 3 });
  const face = h("div", { class: "album-set__card", "aria-hidden": "true" });
  void loadCards(set.id).then((cards) => {
    const have = new Set<number>();
    let best: Card | undefined;
    cards.forEach((card, i) => {
      if (!Object.keys(countsFor(card.id)).length) return;
      have.add(i + 1);
      if (!best || rarityInfo(card.rarity).rank >= rarityInfo(best.rarity).rank) best = card;
    });
    map.update({ owned: have });
    if (!best) return;
    const variant = (Object.keys(countsFor(best.id)) as Variant[])[0];
    face.append(cardEl(best, variant));
    face.title = t.album.bestCard(best.name, set.name);
  });
  return h(
    "li",
    { class: "album-set" },
    face,
    h("h3", null, h("a", { href: `#/album/${set.id}` }, set.name)),
    score(unique, set.total),
    map.el,
  );
}

/** Sady, ze kterých hráč nic nemá: jen jména s počtem karet. */
const emptySets = (items: SetSummary[], label: string | null) =>
  h(
    "div",
    { class: "album-rest" },
    label ? h("p", { class: "t-note" }, label) : null,
    h("ul", null, ...items.map(({ set }) => h("li", null, h("a", { href: `#/album/${set.id}` }, set.name, h("span", null, set.total))))),
  );

/** Vitrína v malém: devět míst, prázdná jsou díry. Celá je odkaz. */
function showcaseLink() {
  const page = h("span", { class: "album-case__page", "aria-hidden": "true" }, ...Array.from({ length: SHOWCASE_SLOTS }, (_, i) => h("span", null, numberSlot(i + 1))));
  if (getState().showcase.length)
    void loadShowcase()
      .then((items) => items.forEach((item, i) => item && page.children[i].replaceChildren(showcaseImage(item))))
      .catch(() => undefined); // bez seznamu skutečných karet zůstanou místa prázdná
  return h("a", { class: "album-case", href: "#/showcase" }, h("span", { class: "t-head" }, t.showcase.title), page);
}

async function renderOverview(root: HTMLElement) {
  const sets = await loadSets();
  const { perSet, entries } = summarize(sets);
  const unique = perSet.reduce((n, s) => n + s.unique, 0);
  // stránka má barvu sady, ze které hráč naposledy otevíral
  setTheme(sets.find((s) => s.id === getState().history[0]?.setId)?.id ?? sets[0]?.id);

  const worth = h("b", null, "…");
  root.classList.add("album-home");
  root.append(
    h(
      "div",
      { class: "album-home__top" },
      h("div", { class: "album-home__title" }, h("h1", null, t.album.title), h("a", { class: "btn", href: "#/stats" }, t.album.statsLink)),
      unique
        ? h("p", { class: "album-sum" }, h("b", null, unique), ` ${t.album.worth(unique)} `, worth)
        : emptyState("album", t.album.empty, h("a", { class: "btn btn--primary", href: "#/shop" }, t.common.toShop)),
      unique || getState().showcase.length ? showcaseLink() : null,
    ),
    h(
      "div",
      { class: "album-home__sets" },
      // Sady podle éry; otevřené jsou éry, ze kterých už něco máš (a nejnovější).
      ...groupBySeries(perSet, (p) => p.set.series).map(({ series, items }, i) => {
        const have = items.reduce((n, s) => n + s.unique, 0);
        const total = items.reduce((n, s) => n + s.set.total, 0);
        const started = items.filter((s) => s.unique > 0);
        const rest = items.filter((s) => s.unique === 0);
        return eraSection({
          view: "album",
          series,
          meta: have ? t.album.eraMeta(have, total) : t.common.sets(items.length),
          defaultOpen: i === 0 || have > 0,
          build: () => {
            const body = document.createDocumentFragment();
            if (started.length) body.append(h("ul", { class: "album-sets" }, ...started.map(setRow)));
            if (rest.length) body.append(emptySets(rest, started.length ? t.album.noCardsYet : null));
            return body;
          },
        });
      }),
    ),
  );

  if (!unique) return;
  const prices = await loadSetPrices([...new Set(entries.map((e) => setIdOfCard(e.id)))]);
  const sum: PriceTotal = {};
  for (const e of entries) addPrice(sum, variantPrice(prices[e.id], e.variant), e.n);
  worth.textContent = oneValue(sum) || t.prices.unavailable;
}

// --- Album jedné sady ------------------------------------------------------

function sortOwned(list: Owned[], sort: Sort, prices: Record<string, CardPrice>) {
  const byNumber = (a: Owned, b: Owned) =>
    (a.card.prefix ?? "").localeCompare(b.card.prefix ?? "") || a.card.number - b.card.number;
  const cmp: Record<Sort, (a: Owned, b: Owned) => number> = {
    number: byNumber,
    rarity: (a, b) => rarityInfo(b.card.rarity).rank - rarityInfo(a.card.rarity).rank || byNumber(a, b),
    name: (a, b) => a.card.name.localeCompare(b.card.name, "cs") || byNumber(a, b),
    price: (a, b) =>
      sortValue(variantPrice(prices[b.card.id], shownVariant(b))) - sortValue(variantPrice(prices[a.card.id], shownVariant(a))) ||
      byNumber(a, b),
    count: (a, b) => b.total - a.total || byNumber(a, b),
  };
  return [...list].sort(cmp[sort]);
}

/** Cena zobrazeného provedení karty (EUR, jinak USD), nebo prázdný text. */
const priceText = (o: Owned, prices: Record<string, CardPrice>) => oneValue(variantPrice(prices[o.card.id], shownVariant(o)));

/** Bez háčků a velkých písmen: „flabebe“ najde Flabébé. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Číslo karty tak, jak ho hráč napíše: „57“, „057“, „57/217“, „#57“ i „tg3“. */
const foldNumber = (s: string) => fold(s).replace(/^#/, "").replace(/\/.*$/, "").replace(/^([a-z]*)0+(?=\d)/, "$1");

interface Placed {
  item: Owned;
  large: boolean;
  /** Sloupec na telefonu (1–3), když je ve trojici velká karta. */
  col?: number;
}

/**
 * Rozdělí seznam po třech: ve trojici se vzácnou kartou dostane ta nejvzácnější velké místo
 * a zbylé dvě stojí vedle ní nad sebou. Řady tak vždy vyjdou a čísla jdou po sobě.
 */
function place(list: Owned[], enlarge: boolean): Placed[] {
  const out: Placed[] = [];
  for (let i = 0; i < list.length; i += 3) {
    const trio = list.slice(i, i + 3);
    const rare = enlarge ? trio.filter((o) => o.total > 0 && isLarge(o.card)) : [];
    const big = rare.sort((a, b) => rarityInfo(b.card.rarity).rank - rarityInfo(a.card.rarity).rank)[0];
    const left = trio[0] === big;
    for (const item of trio) out.push({ item, large: item === big, col: big && (item === big ? (left ? 1 : 2) : left ? 3 : 1) });
  }
  return out;
}

/** Karty poprvé získané z posledního balíčku sady (nejvýš den zpátky): v albu jsou „nové“. */
function freshIds(setId: string, owned: Owned[]): Set<string> {
  const { history, firstSeen } = getState();
  const last = history.find((r) => r.setId === setId)?.at;
  if (last === undefined || Date.now() - last > 24 * 3600 * 1000) return new Set();
  return new Set(owned.filter((o) => o.total > 0 && (firstSeen[o.card.id] ?? 0) >= last).map((o) => o.card.id));
}

/** Lišta hledání při posunu dolů ustoupí kartám, při posunu nahoru se vrátí (jen na telefonu). */
function yieldOnScroll(root: HTMLElement, bar: HTMLElement) {
  let last = window.scrollY;
  const onScroll = () => {
    if (!root.isConnected) return window.removeEventListener("scroll", onScroll);
    const y = window.scrollY;
    if (Math.abs(y - last) < 8) return;
    bar.classList.toggle("is-away", y > last && y > 320 && !bar.contains(document.activeElement));
    last = y;
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  bar.addEventListener("focusin", () => bar.classList.remove("is-away"));
}

async function renderSetAlbum(root: HTMLElement, setId: string) {
  const sets = await loadSets();
  const set = sets.find((s) => s.id === setId);
  if (!set) {
    root.append(emptyState("album", t.common.unknownSet, h("a", { class: "btn", href: "#/album" }, t.album.allSets)));
    return;
  }
  setTheme(set.id);
  const cards = await loadCards(set.id);
  const owned = ownedOf(cards);
  const unique = owned.filter((o) => o.total > 0).length;
  const extra = owned.reduce((n, o) => n + Math.max(0, o.total - 1), 0);
  const missing = owned.length - unique;
  const opened = getState().opened[set.id] ?? 0;
  const gods = getState().godPacks[set.id] ?? 0;
  const fresh = freshIds(set.id, owned);
  const prefs = loadPrefs();
  let query = "";
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let prices: Record<string, CardPrice> = {};

  const rarities = [...new Set(cards.map((c) => c.rarity))].sort((a, b) => (RARITIES[a]?.rank ?? 0) - (RARITIES[b]?.rank ?? 0));
  if (!rarities.includes(prefs.rarity)) prefs.rarity = "";

  const value = h("b", { class: "t-fig" }, unique ? "…" : formatEur(0));
  const grid = h("div", { class: "card-grid set-album__grid" });
  const countEl = h("p", { class: "set-album__count", role: "status" });
  const priceSlots = new Map<Owned, HTMLElement>();

  const matching = () => {
    const q = fold(query.trim());
    const number = foldNumber(query.trim());
    return owned.filter((o) => {
      if (prefs.rarity && o.card.rarity !== prefs.rarity) return false;
      if (prefs.filter === "owned" && o.total === 0) return false;
      if (prefs.filter === "missing" && o.total > 0) return false;
      if (prefs.filter === "dupes" && o.total < 2) return false;
      return !q || fold(o.card.name).includes(q) || foldNumber(cardNumber(o.card)) === number;
    });
  };

  const tile = ({ item, large, col }: Placed) => {
    const price = h("span", null, priceText(item, prices));
    priceSlots.set(item, price);
    const el = cardTile(item.card, {
      count: item.total,
      variant: shownVariant(item),
      fresh: fresh.has(item.card.id),
      price,
      large,
      onclick: () => openCardModal(item.card, set),
    });
    if (col) el.classList.add(`at-${col}`);
    const card = el.querySelector<HTMLElement>(".pcard");
    if (card) enableTilt(card, { gyro: false });
    return el;
  };

  const render = () => {
    savePrefs(prefs);
    const list = matching();
    const narrowed = Boolean(query.trim() || prefs.rarity || prefs.filter !== "all");
    countEl.textContent = t.album.count(list.length);
    countEl.classList.toggle("visually-hidden", !narrowed);
    missingBtn.setAttribute("aria-pressed", String(prefs.filter === "missing"));
    filters.update();
    priceSlots.clear();
    // ve výběru jedné rarity jsou si karty rovné, velké místo nemá žádná
    grid.replaceChildren(...place(sortOwned(list, prefs.sort, prices), !prefs.rarity).map(tile));
    if (list.length === 0) grid.append(emptyState("search", t.album.noMatch));
  };
  /** Změna výběru: když je hráč v seznamu níž, vrátí se na jeho začátek. */
  const rerender = () => {
    render();
    const top = grid.getBoundingClientRect().top;
    if (top < 0) window.scrollBy({ top: top - 156, behavior: "instant" });
  };

  const missingBtn = h(
    "button",
    {
      class: "btn find__missing",
      type: "button",
      onclick: () => {
        prefs.filter = prefs.filter === "missing" ? "all" : "missing";
        rerender();
      },
    },
    t.album.missing(missing),
  );
  // kompletní sada: nic nechybí, tlačítko by jen vyprázdnilo seznam
  missingBtn.hidden = missing === 0;
  const change = <T,>(set: (v: T) => void) => (v: T) => (set(v), rerender());
  const filters = filterButton({
    groups: () => [
      {
        label: t.album.show,
        options: (["all", "owned", "missing", "dupes"] as Filter[]).map((value) => ({ value, label: t.album.filter[value] })),
        value: prefs.filter,
        onchange: change((v: string) => (prefs.filter = v as Filter)),
      },
      {
        label: t.album.sort,
        options: (["number", "rarity", "name", "price", "count"] as Sort[]).map((value) => ({ value, label: t.album.sortBy[value] })),
        value: prefs.sort,
        onchange: change((v: string) => (prefs.sort = v as Sort)),
      },
      {
        label: t.album.rarity,
        options: [{ value: "", label: t.album.allRarities }, ...rarities.map((r) => ({ value: r, label: r, mark: r }))],
        value: prefs.rarity,
        onchange: change((v: string) => (prefs.rarity = v)),
      },
    ],
    active: () => Number(prefs.filter !== "all") + Number(prefs.sort !== "number") + Number(prefs.rarity !== ""),
    result: () => t.kit.showCards(matching().length),
    reset: () => {
      Object.assign(prefs, defaultPrefs);
      rerender();
    },
  });

  const listed = (has: (id: string) => boolean) => new Set(cards.flatMap((c, i) => (has(c.id) ? [i + 1] : [])));
  const have = new Set(owned.filter((o) => o.total > 0).map((o) => o.card.id));
  const find = h(
    "div",
    { class: "find", role: "search" },
    h("input", {
      class: "find__input",
      type: "search",
      enterkeyhint: "search",
      autocomplete: "off",
      "aria-label": t.album.search,
      placeholder: t.album.searchPlaceholder,
      // Překreslení stovek karet až po krátké pauze v psaní, ne po každém písmenu.
      oninput: (e: Event) => {
        query = (e.target as HTMLInputElement).value;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(rerender, 160);
      },
    }),
    missingBtn,
    filters.el,
  );
  root.classList.add("set-album");
  root.append(
    h(
      "div",
      { class: "set-album__side" },
      h(
        "div",
        { class: "set-album__head" },
        titleRow("#/album", t.album.allSets, set.name),
        score(unique, owned.length),
        h(
          "div",
          { class: "set-album__facts" },
          value,
          h("span", null, [t.album.packCount(opened), gods && t.album.godPackCount(gods)].filter(Boolean).join(", ")),
          h("span", null, t.album.dupeCount(extra)),
        ),
        setMap(set, { owned: listed((id) => have.has(id)), fresh: listed((id) => fresh.has(id)) }).el,
      ),
      find,
    ),
    h("div", { class: "set-album__list" }, countEl, grid),
  );
  render();
  yieldOnScroll(root, find);

  prices = await loadSetPrices(priceIds(cards));
  if (unique) value.textContent = oneValue(collectionValue(owned, prices)) || t.prices.unavailable;
  // Ceny se doplní do hotových dlaždic; mřížka se přestaví jen při řazení podle ceny.
  // (Přestavění stovek dlaždic problikávalo a klepnutí v tu chvíli mohlo minout kartu.)
  if (!grid.isConnected) return;
  if (prefs.sort === "price") render();
  else for (const [o, el] of priceSlots) el.textContent = priceText(o, prices);
}

export async function renderAlbum(root: HTMLElement, setId?: string) {
  return setId ? renderSetAlbum(root, setId) : renderOverview(root);
}
