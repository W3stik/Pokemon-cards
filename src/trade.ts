// Směna duplikátů: za karty, které má hráč navíc, dostane kartu, která mu chybí.
// Počítá se tržní cena v EUR (Cardmarket): duplikáty za polovinu, chtěná karta za plnou.
// Poslední kus žádného provedení se nikdy nevymění. Vše v celých centech, ať součty sedí.
import { loadCards, loadSets, setIdOfCard, setOfCard } from "./data";
import { rarityInfo } from "./odds";
import { type CardPrice, loadSetPrices, variantPrice } from "./prices";
import { collectionKey, getState, recordTrade, TradeError, type TradeErrorCode } from "./store";
import type { Card, Variant } from "./types";

/** Za jakou část ceny se počítají duplikáty. */
export const SPARE_RATE = 0.5;

/**
 * Nejvyšší uznaná cena v EUR podle pořadí rarity (RARITIES.rank). Trend z Cardmarketu je občas
 * nesmysl (Common Quaxly ze Surging Sparks za 13 €); stropy jsou nad skutečnými cenami
 * všech sad z prosince 2026. Podle pořadí, ne jména, aby platily i pro rarity nových sad.
 */
const CAP_BY_RANK = [3, 3, 15, 60, 80, 300, 1500, 1500, 4000, 4000, 4000];
/** Reverse holo běžných karet bývá několikrát dražší než normální provedení. */
const REVERSE_CAP = 3;
/** Staré sady (Base až e-Card): i běžné karty tam opravdu stojí desítky eur, strop se jich netýká. */
const OLD_PRINT = /^(base|gym|neo|ecard)\d/;

/** Karty a ceny, se kterými se počítá (`loadMarket`). */
export interface Market {
  cards: Map<string, Card>;
  prices: Record<string, CardPrice | undefined>;
}

/** Nabídka: klíč sbírky → kusy. */
export type Offer = Record<string, number>;

export interface Spare {
  /** Klíč sbírky „id|provedení“. */
  key: string;
  card: Card;
  variant: Variant;
  /** Kolik kusů jde nabídnout (o jeden míň, než hráč má). */
  count: number;
  /** Uznaná tržní cena kusu v centech; počítá se z ní SPARE_RATE. */
  cents: number;
}

export interface Quote {
  /** Uznaná cena chtěné karty (EUR), null = bez ceny. */
  price: number | null;
  /** Hodnota nabídky po uplatnění SPARE_RATE (EUR). */
  value: number;
  /** Kolik ještě chybí (EUR), 0 = stačí. */
  missing: number;
  /** Naplnění ukazatele 0–1. */
  progress: number;
  /** Proč směna nejde; null = může proběhnout. */
  error: TradeErrorCode | null;
}

/** Uznaná cena provedení karty v centech; null = cena v EUR chybí. */
export function tradeCents(card: Card, variant: Variant, price: CardPrice | undefined): number | null {
  const eur = variantPrice(price, variant).eur;
  if (eur === undefined || !(eur > 0)) return null;
  const rank = Math.min(CAP_BY_RANK.length - 1, Math.max(0, rarityInfo(card.rarity).rank));
  const cap = OLD_PRINT.test(card.id) ? Infinity : CAP_BY_RANK[rank] * (variant === "normal" ? 1 : REVERSE_CAP);
  return Math.max(1, Math.round(Math.min(eur, cap) * 100));
}

/** Kolik centů tržní ceny duplikátů je potřeba na kartu za `cents`. */
const needed = (cents: number) => Math.ceil(cents / SPARE_RATE);

const splitKey = (key: string) => {
  const cut = key.lastIndexOf("|");
  return { id: key.slice(0, cut), variant: key.slice(cut + 1) as Variant };
};

/** Karty navíc od nejlevnější. Karty bez ceny a neznámé se vynechají. */
export function listSpares(market: Market, collection: Record<string, number> = getState().collection): Spare[] {
  const out: Spare[] = [];
  for (const [key, n] of Object.entries(collection)) {
    if (n < 2) continue;
    const { id, variant } = splitKey(key);
    const card = market.cards.get(id);
    const cents = card ? tradeCents(card, variant, market.prices[id]) : null;
    if (card && cents !== null) out.push({ key, card, variant, count: n - 1, cents });
  }
  return out.sort((a, b) => a.cents - b.cents || rarityInfo(a.card.rarity).rank - rarityInfo(b.card.rarity).rank || (a.key < b.key ? -1 : 1));
}

/** Spočítá nabídku a zkontroluje ji; nic nemění. */
export function quoteTrade(wantedId: string, offer: Offer, market: Market, collection: Record<string, number> = getState().collection): Quote {
  const wanted = market.cards.get(wantedId);
  const cents = wanted ? tradeCents(wanted, "normal", market.prices[wantedId]) : null;
  const items = Object.entries(offer).filter(([, n]) => n !== 0);
  let sum = 0;
  let problem: TradeErrorCode | null = null;
  for (const [key, n] of items) {
    const { id, variant } = splitKey(key);
    const card = market.cards.get(id);
    const unit = card ? tradeCents(card, variant, market.prices[id]) : null;
    if (!Number.isInteger(n) || n < 0 || n >= (collection[key] ?? 0)) problem ??= "not_enough_copies";
    else if (unit === null) problem ??= "offer_no_price";
    else sum += unit * n;
  }
  const need = cents === null ? 0 : needed(cents);
  const owned = (["normal", "reverse", "pokeball", "masterball"] as Variant[]).some((v) => collection[collectionKey(wantedId, v)]);
  const error: TradeErrorCode | null = !wanted
    ? "unknown_card"
    : owned
      ? "already_owned"
      : cents === null
        ? "no_price"
        : items.length === 0
          ? "empty_offer"
          : (problem ?? (sum < need ? "too_little" : null));
  return {
    price: cents === null ? null : cents / 100,
    value: (sum * SPARE_RATE) / 100,
    missing: (Math.max(0, need - sum) * SPARE_RATE) / 100,
    progress: need ? Math.min(1, sum / need) : 0,
    error,
  };
}

/**
 * „Vybrat za mě“: nejlevnější duplikáty, které na kartu stačí. Null = nestačí ani všechny.
 * Z výběru nejde ubrat žádný kus, takže se přeplatí vždy o míň, než stojí nejlevnější vybraná karta.
 */
export function pickOffer(wantedId: string, market: Market, collection: Record<string, number> = getState().collection): Offer | null {
  const wanted = market.cards.get(wantedId);
  const cents = wanted ? tradeCents(wanted, "normal", market.prices[wantedId]) : null;
  if (cents === null) return null;
  const spares = listSpares(market, collection).filter((s) => s.card.id !== wantedId);
  const taken = spares.map(() => 0);
  let over = -needed(cents);
  for (let i = 0; i < spares.length && over < 0; i++) {
    taken[i] = Math.min(spares[i].count, Math.ceil(-over / spares[i].cents));
    over += taken[i] * spares[i].cents;
  }
  if (over < 0) return null;

  // Co je navíc, se vrátí hráči – nejdřív ty dražší.
  const giveBack = () => {
    for (let i = spares.length - 1; i >= 0; i--) {
      const n = Math.min(taken[i], Math.floor(over / spares[i].cents));
      taken[i] -= n;
      over -= n * spares[i].cents;
    }
  };
  giveBack();
  // Výměna jednoho vybraného kusu za levnější nevybraný, dokud se tím přeplatek zmenšuje.
  while (over > 0) {
    let best: [number, number] | null = null;
    let gain = 0;
    for (let i = 0; i < spares.length; i++) {
      if (!taken[i]) continue;
      for (let j = i - 1; j >= 0; j--) {
        const diff = spares[i].cents - spares[j].cents;
        if (diff > over) break; // dál jsou už jen levnější
        if (taken[j] < spares[j].count && diff > gain) {
          gain = diff;
          best = [i, j];
        }
      }
    }
    if (!best) break;
    taken[best[0]]--;
    taken[best[1]]++;
    over -= gain;
    giveBack();
  }
  return Object.fromEntries(spares.flatMap((s, i) => (taken[i] ? [[s.key, taken[i]]] : [])));
}

/** Provede směnu. Znovu všechno ověří nad čerstvým stavem; vrací kód chyby, nebo null = hotovo. */
export function makeTrade(wantedId: string, offer: Offer, market: Market): TradeErrorCode | null {
  const items = Object.fromEntries(Object.entries(offer).filter(([, n]) => n !== 0));
  try {
    recordTrade(wantedId, items, (s) => {
      const { error } = quoteTrade(wantedId, items, market, s.collection);
      if (error) throw new TradeError(error);
    });
    return null;
  } catch (err) {
    if (err instanceof TradeError) return err.code;
    throw err;
  }
}

/** Načte karty a ceny sad, ze kterých má hráč duplikáty, a sady chtěné karty. */
export async function loadMarket(wantedId: string): Promise<Market> {
  const sets = await loadSets();
  const ids = [wantedId, ...Object.entries(getState().collection).flatMap(([key, n]) => (n > 1 ? [splitKey(key).id] : []))];
  const setIds = new Set(ids.flatMap((id) => setOfCard(id, sets)?.id ?? []));
  const [lists, prices] = await Promise.all([
    Promise.all([...setIds].map((id) => loadCards(id))),
    loadSetPrices([...new Set(ids.map(setIdOfCard))]),
  ]);
  return { cards: new Map(lists.flat().map((c) => [c.id, c])), prices };
}
