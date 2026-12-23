// Moje karty po sadách: postup, chybějící karty, hledání pro ruční přidání. Seznam karet je
// ten ze skeneru (db.ts), takže „celá sada“ = karty, které aplikace zná (jen s obrázkem).
import { loadCards, loadSets, setIdOfCard } from "../data";
import { t } from "../i18n";
import { addPrice, type CardPrice, loadSetPrices, type PriceTotal, variantPrice } from "../prices";
import { getState } from "../store";
import type { Card, Variant } from "../types";
import { cachedInfo } from "./cardInfo";
import type { ScanCard, ScanIndex } from "./db";

export interface RealCard {
  /** Id v TCGdex. */
  id: string;
  /** Karta ze seznamu; undefined = seznam ji (už) nezná. */
  card?: ScanCard;
  counts: Partial<Record<Variant, number>>;
  /** Kusů celkem, 0 = chybí. */
  total: number;
}

export interface RealSet {
  id: string;
  name: string;
  serie: string;
  year: number;
  /** Různých karet, které hráč má / které aplikace v sadě zná. */
  owned: number;
  known: number;
  copies: number;
  value: PriceTotal;
}

type PriceOf = (id: string) => CardPrice | undefined;
const cachedPrice: PriceOf = (id) => cachedInfo(id)?.price;

/** Skutečné karty hráče, provedení pohromadě. */
export function ownedReal(index: ScanIndex, real: Record<string, number> = getState().real): RealCard[] {
  const map = new Map<string, RealCard>();
  for (const [key, n] of Object.entries(real)) {
    const cut = key.lastIndexOf("|");
    const id = key.slice(0, cut);
    let o = map.get(id);
    if (!o) map.set(id, (o = { id, card: index.byId.get(id), counts: {}, total: 0 }));
    o.counts[key.slice(cut + 1) as Variant] = n;
    o.total += n;
  }
  return [...map.values()];
}

/** Hodnota všech kusů. */
export function realValue(cards: RealCard[], priceOf: PriceOf = cachedPrice): PriceTotal {
  const total: PriceTotal = {};
  for (const c of cards)
    for (const [variant, n] of Object.entries(c.counts) as [Variant, number][]) addPrice(total, variantPrice(priceOf(c.id), variant), n);
  return total;
}

/** Sady, ze kterých hráč něco má, od nejnovější. Karty, které seznam nezná, v žádné sadě nejsou. */
export function realSets(index: ScanIndex, real: Record<string, number> = getState().real, priceOf: PriceOf = cachedPrice): RealSet[] {
  const bySet = new Map<string, RealCard[]>();
  for (const o of ownedReal(index, real)) {
    if (!o.card) continue;
    const list = bySet.get(o.card.setId);
    if (list) list.push(o);
    else bySet.set(o.card.setId, [o]);
  }
  return index.file.sets
    .flatMap((set, order) => {
      const cards = bySet.get(set.id);
      if (!cards) return [];
      const info: RealSet = {
        id: set.id,
        name: set.name,
        serie: set.serie,
        year: set.year,
        owned: cards.length,
        known: set.cards.length,
        copies: cards.reduce((a, c) => a + c.total, 0),
        value: realValue(cards, priceOf),
      };
      return [{ info, order }];
    })
    .sort((a, b) => b.info.year - a.info.year || b.order - a.order)
    .map((s) => s.info);
}

/** Všechny známé karty sady v pořadí čísel; chybějící mají `total` 0. */
export function realSetCards(index: ScanIndex, setId: string, real: Record<string, number> = getState().real): RealCard[] {
  const owned = new Map(ownedReal(index, real).map((o) => [o.id, o]));
  return index.cards.filter((c) => c.setId === setId).map((card) => owned.get(card.id) ?? { id: card.id, card, counts: {}, total: 0 });
}

export const missingCards = (cards: RealCard[]) => cards.filter((c) => c.total === 0);

/** Prostý text se seznamem chybějících karet (do zprávy nebo do obchodu). */
export function missingText(cards: RealCard[]): string {
  const missing = missingCards(cards).flatMap((c) => c.card ?? []);
  if (missing.length === 0) return "";
  return [t.realSets.exportTitle(missing[0].setName, missing.length), ...missing.map((c) => `${c.number} ${c.name}`)].join("\n");
}

// --- Hledání ------------------------------------------------------------------

/** Malá písmena bez diakritiky a interpunkce („Farfetch'd“ → „farfetchd“, „Ho-Oh“ → „ho oh“). */
const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’.]/g, "")
    .replace(/[-–\s]+/g, " ")
    .trim()
    .toLowerCase();

/** Číslo karty bez úvodních nul a počtu karet v sadě: „057/191“ → „57“, „TG05“ → „tg5“. */
const plainNumber = (s: string) =>
  s
    .toLowerCase()
    .replace(/^#/, "")
    .replace(/\/.*$/, "")
    .replace(/^([a-z]*)0+(?=\d)/, "$1");

interface SearchRow {
  card: ScanCard;
  name: string;
  set: string;
  number: string;
  order: number;
}
const rows = new WeakMap<ScanIndex, SearchRow[]>();
function searchRows(index: ScanIndex): SearchRow[] {
  let list = rows.get(index);
  if (!list) {
    list = index.cards.map((card, order) => ({ card, name: plain(card.name), set: plain(card.setName), number: plainNumber(card.number), order }));
    rows.set(index, list);
  }
  return list;
}

/**
 * Hledá podle jména, čísla a sady, slova jdou kombinovat („pikachu 57“, „charizard base“).
 * Nejdřív přesná jména, pak začátky, ve shodě novější sady. `total` = kolik karet vyhovělo celkem.
 */
export function searchCards(index: ScanIndex, query: string, limit = 60): { cards: ScanCard[]; total: number } {
  const text = plain(query.replace(/(\d)\/\w+/g, "$1"));
  const words = text.split(" ").filter(Boolean);
  if (words.length === 0) return { cards: [], total: 0 };
  const numbers = words.map(plainNumber);
  const found: { row: SearchRow; score: number }[] = [];
  for (const row of searchRows(index)) {
    if (!words.every((w, i) => row.name.includes(w) || row.set.includes(w) || (numbers[i] && row.number === numbers[i]))) continue;
    const score = row.name === text ? 0 : row.name.startsWith(words[0]) ? 1 : ` ${row.name}`.includes(` ${words[0]}`) ? 2 : 3;
    found.push({ row, score });
  }
  found.sort((a, b) => a.score - b.score || b.row.card.year - a.row.card.year || a.row.order - b.row.order);
  return { cards: found.slice(0, limit).map((f) => f.row.card), total: found.length };
}

// --- Spojení s herními sadami -------------------------------------------------

/**
 * Id karty v TCGdex podle adresy jejího obrázku; null u karet s obrázkem odjinud (Classic Collection).
 * Galerie (TG03, GG01, SV107) mají obrázky ve složce hlavní sady, ale jsou to vlastní sady (swsh9tg).
 */
export function realIdOf(card: Card): string | null {
  const m = /tcgdex\.net\/[^/]+\/[^/]+\/([^/]+)\/([^/]+)\/high\.webp$/.exec(card.imgLarge);
  if (!m) return null;
  const gallery = /^(TG|GG|SV)\d/.exec(m[2])?.[1].toLowerCase() ?? "";
  return `${m[1]}${gallery}-${m[2]}`;
}

/**
 * Přibalené ceny skutečné sady, když je i ve hře (klíč = id TCGdex), jinak prázdné. Šetří dotazy:
 * ceny chybějících karet by jinak znamenaly jeden požadavek na TCGdex za každou.
 */
export async function bundledPrices(index: ScanIndex, setId: string): Promise<Record<string, CardPrice>> {
  const name = index.file.sets.find((s) => s.id === setId)?.name.toLowerCase();
  const set = (await loadSets()).find((s) => s.name.toLowerCase() === name);
  if (!set) return {};
  const cards = await loadCards(set.id);
  const prices = await loadSetPrices([...new Set(cards.map((c) => setIdOfCard(c.id)))]);
  return Object.fromEntries(
    cards.flatMap((c) => {
      const id = realIdOf(c);
      return id?.startsWith(`${setId}-`) && prices[c.id] ? [[id, prices[c.id]]] : [];
    }),
  );
}
