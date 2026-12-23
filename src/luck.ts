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
  for (const set of sets) {
    if (setFilter && set.id !== setFilter) continue;
    const packs = state.opened[set.id] ?? 0;
    if (!packs) continue;
    const pool = new Map<string, number>();
    for (const c of cards.values()) if (setOfCard(c.id, sets)?.id === set.id) pool.set(c.rarity, (pool.get(c.rarity) ?? 0) + 1);
    for (const [rarity, perPack] of expectedPerPack(packProfile(set.id), pool)) {
      if (rarityInfo(rarity).rank >= LUCK_MIN_RANK) row(rarity).expected += perPack * packs;
    }
  }
  for (const [key, n] of Object.entries(pulledCounts(state))) {
    const card = cards.get(key.slice(0, key.lastIndexOf("|")));
    if (!card || rarityInfo(card.rarity).rank < LUCK_MIN_RANK) continue;
    if (setFilter && setOfCard(card.id, sets)?.id !== setFilter) continue;
    row(card.rarity).actual += n;
  }
  return [...rows.values()]
    .filter((r) => r.actual > 0 || r.expected >= 0.05)
    .sort((a, b) => rarityInfo(b.rarity).rank - rarityInfo(a.rarity).rank || b.expected - a.expected);
}
