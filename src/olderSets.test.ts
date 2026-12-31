// Sady přidané v prosinci 2026: Delta Reign, éra Sword & Shield s podsadami, Celebrations,
// Evolutions a Base Set. Šance se srovnávají s čísly ze zdrojů (1 : N balíčků) simulací.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { expectedPerPack, PACKS, packProfile, packSize, printsOf, rarityInfo } from "./odds";
import { byRarity, hintLevel, isGodPack, openPack } from "./pack";
import { isGallery, printedNumber } from "./tcgdexSets.js";
import type { Card, SetInfo } from "./types";
import { tierOf } from "./ui/reveal";

const dataDir = new URL("../public/data/", import.meta.url);
const sets: SetInfo[] = JSON.parse(readFileSync(new URL("sets.json", dataDir), "utf8"));
const cardsOf = (id: string): Card[] => JSON.parse(readFileSync(new URL(`${id}.json`, dataDir), "utf8"));

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Počet balíčků na jednu kartu dané rarity (normální provedení) podle zdroje. */
const MEASURED: Record<string, Record<string, number>> = {
  me6: { "Double Rare": 1 / 0.2077, "Ultra Rare": 1 / 0.0806, "Illustration Rare": 1 / 0.1097, "Special Illustration Rare": 80 },
  swsh12pt5: {
    "Rare Secret": 109.4, "Rare Holo VMAX": 39.88, "Rare Holo VSTAR": 26.66, "Rare Holo V": 8.32, "Rare Holo": 5.94,
    "Galarian Gallery Gold": 122.78, "Galarian Gallery Supporter": 34, "Galarian Gallery VMAX": 101, "Galarian Gallery VSTAR": 34,
    "Galarian Gallery V": 32.1, "Galarian Gallery": 4.62, "Radiant Rare": 25.1,
  },
  swsh12: {
    "Alternate Art": 160.7, "Rare Secret": 101.1, "Rare Rainbow": 83, "Rare Ultra": 1 / (1 / 39 + 1 / 105), "Rare Holo VMAX": 142,
    "Rare Holo VSTAR": 33.1, "Rare Holo V": 8.43, "Trainer Gallery Gold": 114.6, "Trainer Gallery Supporter": 75.5,
    "Trainer Gallery VMAX": 146.66, "Trainer Gallery V": 83.2, "Trainer Gallery": 12.1, "Radiant Rare": 21.6,
  },
  swsh11: {
    "Alternate Art": 251.6, "Rare Secret": 118.4, "Rare Rainbow": 71.45, "Rare Ultra": 29.2, "Rare Holo VMAX": 158.5, "Rare Holo VSTAR": 25.1,
    "Rare Holo V": 8.5, "Trainer Gallery Gold": 122.3, "Trainer Gallery V": 73.23, "Trainer Gallery": 11.88, "Radiant Rare": 20.1,
  },
  swsh9: {
    "Alternate Art": 144, "Rare Secret": 133.3, "Rare Rainbow": 68.2, "Rare Ultra": 28.45, "Rare Holo VMAX": 82, "Rare Holo VSTAR": 58.4,
    "Rare Holo V": 7, "Trainer Gallery Gold": 221.5, "Trainer Gallery V": 112.8, "Trainer Gallery": 17.5,
  },
  swsh8: {
    "Alternate Art VMAX": 271, "Alternate Art": 131, "Rare Secret": 124, "Rare Rainbow": 125, "Rare Ultra": 1 / (1 / 61 + 1 / 70),
    "Rare Holo VMAX": 29, "Rare Holo V": 8,
  },
  cel25: { "Rare Secret": 147, "Rare Ultra": 24.5, "Rare Holo VMAX": 13, "Rare Holo V": 4 },
  swsh45: {
    "Rare Rainbow": 81.6, "Rare Ultra": 1 / (1 / 31.6 + 1 / 192.6), "Rare Holo VMAX": 19.7, "Rare Holo V": 9, "Shiny Vault Gold": 98.8,
    "Shiny Vault VMAX": 28, "Shiny Vault V": 16, "Amazing Rare": 17.25, "Shiny Vault": 4.45,
  },
  xy12: { "Retro Secret Rare": 23.2 / 3, "Rare BREAK": 20.1, "Rare Ultra": 15, "Rare Holo EX": 8.3, "Holo Rare": 10.1 },
  base1: { "Holo Rare": 3 },
};
const NEW_SETS = Object.keys(MEASURED);
const N = 60_000;

/** Kolikrát padla která karta a která rarita (jen normální provedení) v N balíčcích. */
function simulate(id: string, seed: number) {
  const pools = byRarity(cardsOf(id));
  const rng = seeded(seed);
  const rarities = new Map<string, number>();
  const cards = new Map<string, number>();
  for (let i = 0; i < N; i++) {
    for (const { card, variant } of openPack(packProfile(id), pools, rng)) {
      cards.set(card.id, (cards.get(card.id) ?? 0) + 1);
      if (variant === "normal") rarities.set(card.rarity, (rarities.get(card.rarity) ?? 0) + 1);
    }
  }
  return { rarities, cards };
}

describe.each(NEW_SETS)("%s", (id) => {
  const cards = cardsOf(id);
  const { rarities, cards: drawn } = simulate(id, 2026);

  it("rarity padají tak často, jak uvádí zdroj", () => {
    for (const [rarity, oneIn] of Object.entries(MEASURED[id])) {
      const expected = N / oneIn;
      // Pět směrodatných odchylek: u pevného semínka to chytí špatné číslo, ne náhodu.
      const tolerance = 5 * Math.sqrt(expected);
      expect(Math.abs((rarities.get(rarity) ?? 0) - expected), `${rarity} 1:${oneIn}`).toBeLessThan(tolerance);
    }
  });

  it("každá karta sady může padnout", () => {
    const missing = cards.filter((c) => !drawn.has(c.id)).map((c) => `${c.id} ${c.name} (${c.rarity})`);
    // MHR 1:1250 a jednotlivé alt arty VMAX 1:1084 padnou v 60 000 balíčcích spolehlivě.
    expect(missing).toEqual([]);
  });

  it("každá karta má malý i velký obrázek", () => {
    for (const c of cards) {
      expect(c.img, c.id).toMatch(/^https:\/\/(assets\.tcgdex\.net\/en\/.+\/low\.webp|images\.scrydex\.com\/pokemon\/.+\/small)$/);
      expect(c.imgLarge, c.id).toMatch(/^https:\/\/(assets\.tcgdex\.net\/en\/.+\/high\.webp|images\.(pokemontcg\.io|scrydex\.com)\/.+)$/);
    }
  });

  it("id karet jsou jedinečná a počet sedí se seznamem sad", () => {
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
    expect(sets.find((s) => s.id === id)?.total).toBe(cards.length);
  });
});

describe("složení balíčků starších sad", () => {
  const packs = (id: string, n = 500) => {
    const pools = byRarity(cardsOf(id));
    const rng = seeded(9);
    return Array.from({ length: n }, () => openPack(packProfile(id), pools, rng));
  };

  it("Base Set má 11 karet: 5 Common, 3 Uncommon, 2 energie a jednu vzácnou, bez reverse", () => {
    expect(packSize(packProfile("base1"))).toBe(11);
    for (const pack of packs("base1")) {
      expect(pack.map((p) => p.card.rarity).slice(0, 10)).toEqual([
        ...Array(5).fill("Common"),
        ...Array(3).fill("Uncommon"),
        ...Array(2).fill("Basic Energy"),
      ]);
      expect(["Rare", "Holo Rare"]).toContain(pack[10].card.rarity);
      expect(pack.every((p) => p.variant === "normal")).toBe(true);
      expect(new Set(pack.map((p) => p.card.id)).size).toBe(11);
    }
  });

  it("Celebrations má 4 karty a nikdy to není god pack", () => {
    for (const pack of packs("cel25", 5000)) {
      expect(pack).toHaveLength(4);
      expect(isGodPack(pack)).toBe(false);
    }
  });

  it("Sword & Shield a Evolutions mají 10 karet a poslední je vzácný slot", () => {
    for (const id of ["swsh12pt5", "swsh12", "swsh11", "swsh9", "swsh8", "swsh45", "xy12"]) {
      for (const pack of packs(id, 200)) {
        expect(pack, id).toHaveLength(10);
        expect(rarityInfo(pack[9].card.rarity).rank, id).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("holo nebo lepší karta padne ve vzácném slotu Sword & Shield ve 40 % balíčků", () => {
    for (const id of ["swsh12pt5", "swsh12", "swsh11", "swsh9", "swsh8", "swsh45"]) {
      const hits = packProfile(id).slots.at(-1)!.hits;
      expect(hits.reduce((n, o) => n + o.p!, 0), id).toBeCloseTo(0.4, 6);
      expect(hits.at(-1)!.p!, id).toBeGreaterThan(0.1);
    }
  });
});

describe("Classic Collection v Celebrations", () => {
  const { cards: drawn } = simulate("cel25", 77);
  const near = (id: string, oneIn: number) => {
    const expected = N / oneIn;
    expect(Math.abs((drawn.get(id) ?? 0) - expected), id).toBeLessThan(5 * Math.sqrt(expected));
  };

  it("váhy pokrývají všech 25 reprintů a dávají měřené šance jednotlivých karet", () => {
    const ids = cardsOf("cel25").filter((c) => c.prefix).map((c) => c.id);
    expect(Object.keys(packProfile("cel25").weights!).sort()).toEqual(ids.sort());
    near("cel25c-4_A", 18.25 * 7); // Charizard
    near("cel25c-145_A", 64); // Garchomp C LV.X
    near("cel25c-8_A", 6.25 * 6); // Dark Gyarados
  });

  it("součet reprintů odpovídá očekávání měřáku štěstí", () => {
    const pool = new Map([...byRarity(cardsOf("cel25"))].map(([r, list]) => [r, list.length]));
    expect(expectedPerPack(packProfile("cel25"), pool).get("Classic Collection")).toBeCloseTo(0.4033, 3);
  });

  it("Classic Collection v 30th Celebration zůstává bez vah", () => {
    expect(PACKS.me55.weights).toBeUndefined();
  });
});

describe("rarity a čísla", () => {
  it("alt arty jsou přesně ty, které TCGplayer prodává jako alternativní", () => {
    const alts = (id: string) => cardsOf(id).filter((c) => c.rarity.startsWith("Alternate Art")).map((c) => `${c.number} ${c.rarity}`);
    const v = (...n: number[]) => n.map((x) => `${x} Alternate Art`);
    expect(alts("swsh8")).toEqual([...v(245, 251, 252, 255, 257), ...[266, 269, 270, 271].map((x) => `${x} Alternate Art VMAX`)]);
    expect(alts("swsh9")).toEqual(v(154, 156, 162, 166));
    expect(alts("swsh11")).toEqual(v(177, 180, 184, 186));
    expect(alts("swsh12")).toEqual(v(177, 181, 184, 186));
    for (const id of ["swsh12pt5", "swsh45", "cel25"]) expect(alts(id), id).toEqual([]);
  });

  it("karty podsad mají vlastní rarity a čísla jako na kartě", () => {
    const galleries = { swsh12pt5: ["GG", 70], swsh12: ["TG", 30], swsh11: ["TG", 30], swsh9: ["TG", 30], swsh45: ["SV", 122] } as const;
    for (const [id, [prefix, count]] of Object.entries(galleries)) {
      const cards = cardsOf(id);
      const sub = cards.filter((c) => c.prefix);
      expect(sub.length, id).toBe(count);
      for (const c of sub) {
        expect(isGallery(c.prefix!)).toBe(true);
        expect(c.id.endsWith(`-${printedNumber(c.number, prefix)}`), c.id).toBe(true);
        expect(c.img, c.id).toContain(`/${printedNumber(c.number, prefix)}/`);
      }
      const main = new Set(cards.filter((c) => !c.prefix).map((c) => c.rarity));
      for (const c of sub) expect(main.has(c.rarity), `${c.id} ${c.rarity}`).toBe(false);
    }
    expect(printedNumber(5, "CC")).toBe("CC5");
    expect(printedNumber(44)).toBe("44");
  });

  it("Charizard z Base Set je zásah, ale náznak na obalu nedává", () => {
    const charizard = cardsOf("base1").find((c) => c.id === "base1-4")!;
    expect(charizard.name).toBe("Charizard");
    const info = rarityInfo(charizard.rarity);
    expect(info.hit).toBe(true);
    expect(tierOf(info.rank)).toBe(1);
    expect(hintLevel([{ card: charizard, variant: "normal" }])).toBe(0);
    // holo karty ze Sword & Shield zůstávají obyčejné
    expect(rarityInfo("Rare Holo").hit).toBe(false);
  });

  it("náznak na obalu zůstává vzácný i u nových sad", () => {
    for (const id of NEW_SETS) {
      const pools = byRarity(cardsOf(id));
      const rng = seeded(4);
      let hinted = 0;
      for (let i = 0; i < 5000; i++) if (hintLevel(openPack(packProfile(id), pools, rng)) > 0) hinted++;
      expect(hinted / 5000, id).toBeLessThan(0.3);
    }
  });

  it("provedení karty jsou ta, která z balíčků sady padají", () => {
    expect(printsOf(packProfile("base1"), "Holo Rare")).toEqual(["normal"]);
    expect(printsOf(packProfile("swsh45"), "Shiny Vault Gold")).toEqual(["normal"]);
    expect(printsOf(packProfile("swsh45"), "Rare Holo")).toEqual(["normal", "reverse"]);
    expect(printsOf(packProfile("me2"), "Common")).toEqual(["normal", "reverse"]);
    expect(printsOf(packProfile("zsv10pt5"), "Rare")).toEqual(["normal", "reverse", "pokeball", "masterball"]);
    expect(printsOf(packProfile("zsv10pt5"), "Ultra Rare")).toEqual(["normal"]);
  });

  it("master set má místo za každé provedení, které může z balíčku padnout, a žádné navíc", () => {
    for (const { id } of sets) {
      const profile = packProfile(id);
      const pools = byRarity(cardsOf(id));
      const possible = new Set([...pools.keys()].flatMap((r) => printsOf(profile, r).map((v) => `${r}|${v}`)));
      // vzácné sloty zesílené, ať padnou všechny výsledky (součet šancí slotu zůstává pod 1)
      const boost = (slots: typeof profile.slots) => slots.map((s) => ({ ...s, hits: s.hits.map((o) => ({ ...o, p: 0.9 / s.hits.length })) }));
      const godPack = profile.godPack && { ...profile.godPack, p: 0.2, slots: boost(profile.godPack.slots) };
      const pulled = new Set<string>();
      const rng = seeded(7);
      for (let i = 0; i < 3000; i++)
        for (const c of openPack({ ...profile, slots: boost(profile.slots), godPack }, pools, rng)) pulled.add(`${c.card.rarity}|${c.variant}`);
      expect([...pulled].sort(), id).toEqual([...possible].sort());
    }
  });

  it("sady bez měření jsou označené", () => {
    expect(Object.entries(PACKS).filter(([, p]) => p.basis).map(([id, p]) => `${id} ${p.basis}`)).toEqual(["me6 estimate", "base1 traditional"]);
  });
});
