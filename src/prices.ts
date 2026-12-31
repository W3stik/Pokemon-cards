// Reálné tržní ceny karet (Cardmarket v EUR, TCGplayer v USD).
//  1. data/prices.json: ceny z TCGdex stažené při buildu (scripts/fetch-prices.mjs, CI denně),
//     takže jsou k dispozici hned a i offline. Pokrývají všechny sady.
//  2. TCGdex (api.tcgdex.net) živě pro jednu kartu v jejím detailu.
// (Dřívější záloha přes Pokémon TCG API po sadách byla pomalá a nespolehlivá a s cenami
// pro všechny sady v souboru už nebyla potřeba.)
import { locale, t } from "./i18n";
import { cardNumber, setIdOfCard } from "./data";
import { parseTcgdexPricing } from "./tcgdexPricing.js";
import { isGallery, normName, TCGDEX_IDS } from "./tcgdexSets.js";
import type { Card, Variant } from "./types";

export interface CardPrice {
  /** Cardmarket trend v EUR. */
  eur?: number;
  eurReverse?: number;
  /** TCGplayer market price v USD. */
  usd?: number;
  usdReverse?: number;
  cardmarketUrl?: string;
  tcgplayerUrl?: string;
  source: "tcgdex";
  updated?: string;
}

type PriceMap = Record<string, CardPrice>;

const TCGDEX = "https://api.tcgdex.net/v2/en";

// Úklid: ceny stažené dřívější zálohou přes Pokémon TCG API (klíče pokemon-packs:prices:*).
try {
  for (const key of Object.keys(localStorage)) if (key.startsWith("pokemon-packs:prices:")) localStorage.removeItem(key);
} catch {
  // nevadí
}

interface BundledFile {
  updated: string;
  cards: Record<string, Omit<CardPrice, "source">>;
}

let bundled: Promise<Map<string, PriceMap>> | null = null;

/** Ceny přibalené k aplikaci, rozdělené podle sady. */
function loadBundled(): Promise<Map<string, PriceMap>> {
  bundled ??= fetch(`${import.meta.env.BASE_URL}data/prices.json`)
    .then((res) => (res.ok ? (res.json() as Promise<BundledFile>) : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((file) => {
      const bySet = new Map<string, PriceMap>();
      for (const [id, price] of Object.entries(file.cards)) {
        const setId = id.slice(0, id.lastIndexOf("-"));
        const map = bySet.get(setId) ?? {};
        map[id] = { ...price, source: "tcgdex", updated: file.updated.slice(0, 10) };
        bySet.set(setId, map);
      }
      return bySet;
    })
    .catch(() => {
      bundled = null; // příští obrazovka ceny zkusí stáhnout znovu
      return new Map();
    });
  return bundled;
}

/** Ceny všech karet sad (včetně podsad, např. me55 + me55c) z přibaleného souboru. */
export async function loadSetPrices(setIds: string[]): Promise<PriceMap> {
  const local = await loadBundled();
  return Object.assign({}, ...setIds.map((id) => local.get(id) ?? {}));
}

/** Cena konkrétního provedení karty. Reverse a vzorované holo mají vlastní cenu, pokud ji trh uvádí. */
export function variantPrice(price: CardPrice | undefined, variant: Variant): { eur?: number; usd?: number } {
  if (!price) return {};
  if (variant === "normal") return { eur: price.eur, usd: price.usd };
  return { eur: price.eurReverse ?? price.eur, usd: price.usdReverse ?? price.usd };
}

/** Cena provedení, které hráč nemá: jen jeho vlastní, cena jiného provedení by u něj mátla. */
export function missingPrintPrice(price: CardPrice | undefined, variant: Variant): { eur?: number; usd?: number } {
  if (variant === "normal") return variantPrice(price, variant);
  return variant === "reverse" ? { eur: price?.eurReverse, usd: price?.usdReverse } : {};
}

// --- Záloha: TCGdex, jen pro jednotlivou kartu -----------------------------

let tcgdexSets: Promise<{ id: string; name: string }[]> | null = null;
const tcgdexSetCards = new Map<string, Promise<{ id: string; localId: string; name: string }[]>>();

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

/** Dohledá cenu jedné karty v TCGdex podle sady a čísla (u reprintů z podsady podle jména). */
export async function tcgdexPrice(card: Card, setName: string): Promise<CardPrice | undefined> {
  try {
    tcgdexSets ??= getJson(`${TCGDEX}/sets`);
    const sets = await tcgdexSets;
    const want = setName.toLowerCase();
    const knownId = TCGDEX_IDS[setIdOfCard(card.id)];
    const set = sets.find((s) => (knownId ? s.id === knownId : s.name.toLowerCase() === want));
    if (!set) return undefined;

    let cards = tcgdexSetCards.get(set.id);
    if (!cards) {
      cards = getJson<{ cards: { id: string; localId: string; name: string }[] }>(`${TCGDEX}/sets/${set.id}`).then(
        (s) => s.cards,
      );
      tcgdexSetCards.set(set.id, cards);
    }
    const match = (await cards).find((c) =>
      !card.prefix
        ? Number(c.localId) === card.number
        : isGallery(card.prefix)
          ? c.localId === cardNumber(card)
          : normName(c.name) === normName(card.name),
    );
    if (!match) return undefined;

    const full = await getJson<{ pricing?: { cardmarket?: { updated?: unknown } } }>(`${TCGDEX}/cards/${match.id}`);
    if (!full.pricing) return undefined;
    const updated = full.pricing.cardmarket?.updated;
    return { ...parseTcgdexPricing(full.pricing), source: "tcgdex", updated: typeof updated === "string" ? updated : undefined };
  } catch {
    tcgdexSets = null;
    return undefined;
  }
}

// „$“ místo „US$“ (britská angličtina i čeština by jinak psaly US$)
const eurFmt = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" });
const usdFmt = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" });

export const formatEur = (v: number | undefined) => (v === undefined ? "–" : eurFmt.format(v));
export const formatUsd = (v: number | undefined) => (v === undefined ? "–" : usdFmt.format(v));

/** Součet cen. Měna, ve které žádná karta cenu nemá, zůstane prázdná (nezobrazí se jako 0). */
export interface PriceTotal {
  eur?: number;
  usd?: number;
}

export function addPrice(total: PriceTotal, price: { eur?: number; usd?: number }, count = 1) {
  if (price.eur !== undefined) total.eur = (total.eur ?? 0) + price.eur * count;
  if (price.usd !== undefined) total.usd = (total.usd ?? 0) + price.usd * count;
}

export function formatTotal(total: PriceTotal, withSource = false): string {
  const parts: string[] = [];
  if (total.eur !== undefined) parts.push(`${formatEur(total.eur)}${withSource ? " (Cardmarket)" : ""}`);
  if (total.usd !== undefined) parts.push(`${formatUsd(total.usd)}${withSource ? " (TCGplayer)" : ""}`);
  return parts.length ? parts.join(" · ") : t.prices.unavailable;
}

/** Hodnota pro řazení: přednostně EUR (Cardmarket), jinak USD. */
export const sortValue = (p: { eur?: number; usd?: number }) => p.eur ?? p.usd ?? -1;
