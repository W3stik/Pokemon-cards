// Pohyb cen skutečných karet: dnešní cena proti průměru Cardmarketu za 30 (7) dní.
// Nic se neukládá navíc, průměry chodí s cenou z TCGdex (cardInfo.ts).
import { variantPrice } from "../prices";
import type { Variant } from "../types";
import { cachedInfo, type CardInfo } from "./cardInfo";
import type { RealCard } from "./realSets";

/** Pod touhle cenou (EUR) se pohyb neukazuje: pár centů by dělalo desítky procent. */
const MIN_PRICE = 1;
/** Větší skok než trojnásobek (nebo pokles pod třetinu) je skoro jistě chyba dat. */
const MAX_JUMP = 3;

export interface PriceChange {
  now: number;
  /** Průměr za 30 dní. */
  average: number;
  /** Průměr za 7 dní, když ho Cardmarket uvádí. */
  average7?: number;
  /** Rozdíl proti průměru za 30 dní v EUR a jako podíl (0,08 = +8 %). */
  diff: number;
  ratio: number;
}

const cents = (v: number) => Math.round(v * 100) / 100;

/** Pohyb ceny jednoho provedení, nebo null (levná karta, chybí průměr, nesmyslný skok). */
export function priceChange(info: CardInfo | undefined, variant: Variant): PriceChange | null {
  const now = variantPrice(info?.price, variant).eur;
  // reverse bez vlastní ceny ukazuje cenu normální karty, průměr musí být ke stejné
  const reverse = variant !== "normal" && info?.price?.eurReverse !== undefined;
  const average = reverse ? info?.averages?.eurReverse30 : info?.averages?.eur30;
  const average7 = reverse ? info?.averages?.eurReverse7 : info?.averages?.eur7;
  if (now === undefined || average === undefined || now < MIN_PRICE || average < MIN_PRICE) return null;
  if (now > average * MAX_JUMP || now * MAX_JUMP < average) return null;
  return { now, average, ...(average7 !== undefined ? { average7 } : {}), diff: cents(now - average), ratio: now / average - 1 };
}

export interface Mover extends PriceChange {
  card: RealCard;
  variant: Variant;
  count: number;
}

export interface Movement {
  /** Rozdíl hodnoty všech započítaných kusů proti průměru za 30 dní (EUR) a jako podíl. */
  diff: number;
  ratio: number;
  /** Kolik kusů se započítalo z kolika. */
  counted: number;
  pieces: number;
  /** Největší pohyby ceny jednoho kusu, bez karet beze změny. */
  movers: Mover[];
}

/** Pohyb celé sbírky; null = žádná karta nemá s čím porovnat. */
export function priceMovement(
  cards: RealCard[],
  top = 3,
  infoOf: (id: string) => CardInfo | undefined = cachedInfo,
): Movement | null {
  const all: Mover[] = [];
  let pieces = 0;
  for (const card of cards)
    for (const [variant, count] of Object.entries(card.counts) as [Variant, number][]) {
      pieces += count;
      const change = priceChange(infoOf(card.id), variant);
      if (change) all.push({ ...change, card, variant, count });
    }
  if (all.length === 0) return null;
  const sum = (value: (m: Mover) => number) => all.reduce((a, m) => a + value(m) * m.count, 0);
  return {
    diff: cents(sum((m) => m.diff)),
    ratio: sum((m) => m.now) / sum((m) => m.average) - 1,
    counted: all.reduce((a, m) => a + m.count, 0),
    pieces,
    movers: all
      .filter((m) => m.diff !== 0)
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || (a.card.id < b.card.id ? -1 : 1))
      .slice(0, top),
  };
}
