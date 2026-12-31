// Měřák štěstí: kolik vzácných karet padlo proti očekávání podle šancí. Čistý výpočet
// bez obrazovky; počítá z karet, které opravdu padly z balíčků (bez směn duplikátů).
import { setOfCard } from "./data";
import { expectedPerPack, packProfile, rarityInfo } from "./odds";
import { type GameState, pulledCounts } from "./store";
import type { Card, SetInfo } from "./types";

/** Měřák počítá s raritami od Double Rare výš (běžné karty padají pořád). */
const LUCK_MIN_RANK = 4;

export interface LuckRow {
  rarity: string;
  actual: number;
  expected: number;
}

/** Řádky měřáku od nejvzácnější rarity; `setFilter` = id sady, prázdné = všechny sady. */
export function luckRows(state: GameState, sets: SetInfo[], cards: Map<string, Card>, setFilter = ""): LuckRow[] {
  const rows = new Map<string, LuckRow>();
  const row = (rarity: string) => {
    let r = rows.get(rarity);
    if (!r) rows.set(rarity, (r = { rarity, actual: 0, expected: 0 }));
    return r;
  };
  // počty karet podle sady a rarity jedním průchodem
  const pools = new Map<string, Map<string, number>>();
  for (const c of cards.values()) {
    const id = setOfCard(c.id, sets)?.id;
    if (!id) continue;
    if (!pools.has(id)) pools.set(id, new Map());
    const pool = pools.get(id)!;
    pool.set(c.rarity, (pool.get(c.rarity) ?? 0) + 1);
  }
  for (const set of sets) {
    if (setFilter && set.id !== setFilter) continue;
    const packs = state.opened[set.id] ?? 0;
    if (!packs) continue;
    for (const [rarity, perPack] of expectedPerPack(packProfile(set.id), pools.get(set.id) ?? new Map())) {
      if (rarityInfo(rarity).rank >= LUCK_MIN_RANK) row(rarity).expected += perPack * packs;
    }
  }
  for (const [key, n] of Object.entries(pulledCounts(state))) {
    // očekávání počítá jen normální provedení (Holo Rare v Evolutions padá i jako reverse)
    if (!key.endsWith("|normal")) continue;
    const card = cards.get(key.slice(0, key.lastIndexOf("|")));
    if (!card || rarityInfo(card.rarity).rank < LUCK_MIN_RANK) continue;
    if (setFilter && setOfCard(card.id, sets)?.id !== setFilter) continue;
    row(card.rarity).actual += n;
  }
  return [...rows.values()]
    .filter((r) => r.actual > 0 || r.expected >= 0.05)
    .sort((a, b) => rarityInfo(b.rarity).rank - rarityInfo(a.rarity).rank || b.expected - a.expected);
}

/** Tohle rozmezí odchylky je obvyklá náhoda (padne do něj zhruba osm hráčů z deseti). */
export const USUAL = 1.28;
/** Od tohoto očekávaného počtu něco znamená i to, že nepadla žádná karta. */
const ENOUGH = 3;

/**
 * O kolik se skutečnost liší od očekávání, měřeno velikostí běžné náhody (Freemanova–Tukeyova
 * odchylka počtu): 0 = přesně podle šancí, nad USUAL je to víc, pod −USUAL míň než obvykle.
 * Poměr skutečnost / očekávání se nehodí: 0 karet proti čekaným 0,2 by vypadalo jako naprostá smůla.
 */
export const deviation = (actual: number, expected: number) => Math.sqrt(actual) + Math.sqrt(actual + 1) - Math.sqrt(4 * expected + 1);

/** Dat je tak málo, že o štěstí nic neříkají. */
export const tooEarly = (actual: number, expected: number) => expected < ENOUGH && (actual < 2 || Math.abs(deviation(actual, expected)) < USUAL);

export interface LuckSummary {
  mood: "none" | "early" | "unlucky" | "usual" | "lucky" | "veryLucky" | "veryUnlucky";
  actual: number;
  expected: number;
  /** Kolik balíčků ještě chybí, než půjde štěstí posoudit (jen `early`; 0 = nejde odhadnout). */
  packsLeft: number;
}

/**
 * Souhrn štěstí z vzácnějších karet (od Illustration Rare; Double Rare padá skoro v každém pátém
 * balíčku). U sad, které nic vzácnějšího nemají (Base Set), ze všech řádků měřáku.
 */
export function luckSummary(rows: LuckRow[], packs: number): LuckSummary {
  const rare = rows.filter((r) => rarityInfo(r.rarity).rank >= 6);
  const counted = rare.length ? rare : rows;
  const actual = counted.reduce((n, r) => n + r.actual, 0);
  const expected = counted.reduce((n, r) => n + r.expected, 0);
  if (!packs) return { mood: "none", actual, expected, packsLeft: 0 };
  if (expected < ENOUGH) return { mood: "early", actual, expected, packsLeft: expected ? Math.ceil((ENOUGH / expected - 1) * packs) : 0 };
  const d = deviation(actual, expected);
  const mood = d >= 2.5 ? "veryLucky" : d >= USUAL ? "lucky" : d <= -2.5 ? "veryUnlucky" : d <= -USUAL ? "unlucky" : "usual";
  return { mood, actual, expected, packsLeft: 0 };
}
