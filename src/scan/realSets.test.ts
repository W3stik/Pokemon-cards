import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Card, SetInfo } from "../types";
import { parseTcgdexAverages, parseTcgdexPricing } from "../tcgdexPricing.js";
import type { CardInfo } from "./cardInfo";
import type { ScanIndex } from "./db";

const storage = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => void storage.set(k, String(v)),
  removeItem: (k: string) => void storage.delete(k),
} as Storage;

const DATA = join(__dirname, "../../public/data");
const read = (path: string) => JSON.parse(readFileSync(join(DATA, path), "utf8"));
// data aplikace z disku místo sítě; ceny podvržené
globalThis.fetch = vi.fn(async (url: string) => {
  const path = String(url).replace(/^.*?data\/|\?.*$/g, "");
  const body = path === "prices.json" ? { updated: "2026-12-23T05:00:00Z", cards: { "sv8-57": { eur: 1.5 }, "sv8-1": { eur: 0.03 } } } : read(path);
  return { ok: true, status: 200, json: async () => body } as Response;
}) as unknown as typeof fetch;

let real: typeof import("./realSets");
let move: typeof import("./priceMove");
let index: ScanIndex;
beforeAll(async () => {
  real = await import("./realSets");
  move = await import("./priceMove");
  index = await (await import("./db")).loadScanIndex();
});

describe("sady v Moje karty", () => {
  const owned = { "sv08-057|normal": 2, "sv08-057|reverse": 1, "sv08-001|normal": 1, "base1-4|normal": 1, "neznama-1|normal": 3 };

  it("postup počítá různé karty z těch, které aplikace zná", () => {
    const sets = real.realSets(index, owned, (id) => (id === "base1-4" ? { source: "tcgdex", eur: 300 } : undefined));
    expect(sets.map((s) => [s.id, s.owned, s.copies])).toEqual([["sv08", 2, 4], ["base1", 1, 1]]);
    expect(sets[0].known).toBe(index.file.sets.find((s) => s.id === "sv08")!.cards.length);
    expect(sets[1].value).toEqual({ eur: 300 });
    expect(real.realSets(index, {})).toEqual([]);
  });

  it("seznam sady má vlastněné i chybějící karty a jde vypsat jako text", () => {
    const cards = real.realSetCards(index, "sv08", owned);
    const missing = real.missingCards(cards);
    expect(missing).toHaveLength(cards.length - 2);
    expect(cards.find((c) => c.id === "sv08-057")).toMatchObject({ total: 3, counts: { normal: 2, reverse: 1 } });
    const lines = real.missingText(cards).split("\n");
    expect(lines).toHaveLength(missing.length + 1);
    expect(lines[0]).toContain("Surging Sparks");
    expect(lines[1]).toBe(`${missing[0].card!.number} ${missing[0].card!.name}`);
    expect(real.missingText(cards.filter((c) => c.total))).toBe("");
  });

  it("hledá podle jména, čísla i sady a bez diakritiky", () => {
    const first = (q: string) => real.searchCards(index, q).cards[0];
    const name57 = index.byId.get("sv08-057")!.name;
    for (const q of [`${name57} 57`, "surging sparks 057", "Surging Sparks #57/191"])
      expect(real.searchCards(index, q).cards.map((c) => c.id)).toContain("sv08-057");
    expect(first("charizard").name).toBe("Charizard");
    // „base set 4“ sedí i na Base Set 2
    expect(real.searchCards(index, "CHARIZARD base set 4").cards.map((c) => c.id)).toEqual(["base4-4", "base1-4"]);
    expect(first("farfetchd").name).toMatch(/^Farfetch.d$/);
    expect(first("ho-oh").name).toBe("Ho-Oh");
    expect(real.searchCards(index, "pokegear").total).toBeGreaterThan(0);
    const many = real.searchCards(index, "pikachu", 5);
    expect(many.cards).toHaveLength(5);
    expect(many.total).toBeGreaterThan(5);
    for (const q of ["", "  ", "xyzxyz"]) expect(real.searchCards(index, q).total).toBe(0);
  });

  it("karty ze hry se podle obrázku spojí se skutečnými", () => {
    let all = 0;
    let linked = 0;
    for (const set of read("sets.json") as SetInfo[])
      for (const card of read(`${set.id}.json`) as Card[]) {
        all++;
        const id = real.realIdOf(card);
        if (id && index.byId.has(id)) linked++;
      }
    expect(linked / all).toBeGreaterThan(0.98);
  });

  it("přibalené ceny jen pro sady, které jsou i ve hře", async () => {
    expect(await real.bundledPrices(index, "sv08")).toMatchObject({ "sv08-057": { eur: 1.5 }, "sv08-001": { eur: 0.03 } });
    expect(await real.bundledPrices(index, "base1")).toEqual({});
  });
});

describe("pohyb cen", () => {
  const info = (pricing: object): CardInfo => ({
    at: 1,
    price: { ...parseTcgdexPricing({ cardmarket: pricing }), source: "tcgdex" },
    averages: parseTcgdexAverages({ cardmarket: pricing }),
  });

  it("průměry patří ke stejnému provedení jako cena", () => {
    expect(parseTcgdexAverages({ cardmarket: { trend: 2, avg7: 1.9, avg30: 1.234, "avg30-holo": 5 } })).toEqual({ eur7: 1.9, eur30: 1.23, eurReverse30: 5 });
    expect(parseTcgdexAverages({ cardmarket: { "trend-holo": 6, avg30: 1, "avg30-holo": 5 } })).toEqual({ eur30: 5, eurReverse30: 5 });
    expect(parseTcgdexAverages({ cardmarket: { trend: 2, avg30: 0 } })).toEqual({});
    expect(parseTcgdexAverages(undefined)).toEqual({});
  });

  it("neukáže levnou kartu, kartu bez průměru ani nesmyslný skok", () => {
    const change = (now: number, avg30?: number) => move.priceChange(info({ trend: now, avg30 }), "normal");
    expect(change(1.08, 1)).toMatchObject({ now: 1.08, average: 1, diff: 0.08 });
    expect(change(1.08, 1)!.ratio).toBeCloseTo(0.08);
    expect(change(0.99, 1.5)).toBeNull();
    expect(change(1.5, 0.99)).toBeNull();
    expect(change(5)).toBeNull();
    expect(change(31, 10)).toBeNull();
    expect(change(3, 10)).toBeNull();
    expect(change(30, 10)).not.toBeNull();
    expect(move.priceChange(undefined, "normal")).toBeNull();
    // údaj uložený starší verzí průměry nemá
    expect(move.priceChange({ at: 1, price: { source: "tcgdex", eur: 5 } }, "normal")).toBeNull();
  });

  it("reverse holo se srovnává se svým průměrem, bez vlastní ceny s normálním", () => {
    expect(move.priceChange(info({ trend: 2, avg30: 2, "trend-holo": 6, "avg30-holo": 5 }), "reverse")).toMatchObject({ now: 6, average: 5 });
    expect(move.priceChange(info({ trend: 2, avg30: 1.5, "avg30-holo": 5 }), "reverse")).toMatchObject({ now: 2, average: 1.5 });
  });

  it("součet bere kusy, největší změny jeden kus", () => {
    const infos: Record<string, CardInfo> = {
      a: info({ trend: 12, avg30: 10 }),
      b: info({ trend: 5, avg30: 10 }),
      c: info({ trend: 4, avg30: 4 }),
      d: info({ trend: 0.1, avg30: 0.2 }),
    };
    const card = (id: string, n: number) => ({ id, counts: { normal: n }, total: n });
    const m = move.priceMovement([card("a", 3), card("b", 1), card("c", 1), card("d", 9)], 3, (id) => infos[id])!;
    expect(m).toMatchObject({ diff: 1, counted: 5, pieces: 14 });
    expect(m.ratio).toBeCloseTo(45 / 44 - 1);
    expect(m.movers.map((x) => [x.card.id, x.diff])).toEqual([["b", -5], ["a", 2]]);
    expect(move.priceMovement([card("d", 1)], 3, (id) => infos[id])).toBeNull();
  });
});
