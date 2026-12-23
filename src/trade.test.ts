import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { CardPrice } from "./prices";
import type { Market, Offer } from "./trade";
import type { Card, SetInfo } from "./types";

const storage = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => void storage.set(k, String(v)),
  removeItem: (k: string) => void storage.delete(k),
} as Storage;
const KEY = "pokemon-packs:state:v1";

let store: typeof import("./store");
let trade: typeof import("./trade");
let luck: typeof import("./luck");
beforeAll(async () => {
  store = await import("./store");
  trade = await import("./trade");
  luck = await import("./luck");
});
beforeEach(() => store.resetState());

const card = (id: string, rarity: string): Card => ({
  id, name: id, number: 1, rarity, supertype: "Pokémon", subtypes: [], types: [], hp: null, artist: null, img: "", imgLarge: "",
});
const eur = (v?: number, reverse?: number): CardPrice => ({ source: "tcgdex", eur: v, eurReverse: reverse });
const market = (list: [string, string, CardPrice?][]): Market => ({
  cards: new Map(list.map(([id, rarity]) => [id, card(id, rarity)])),
  prices: Object.fromEntries(list.map(([id, , p]) => [id, p])),
});
const own = (collection: Record<string, number>) => store.importState(JSON.stringify({ version: 1, collection }));
const total = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

/** Opakovatelná náhoda (mulberry32). */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

describe("cena pro směnu", () => {
  it("nesmyslná cena běžné karty narazí na strop, drahá vzácná ne", () => {
    expect(trade.tradeCents(card("a", "Common"), "normal", eur(13.26))).toBe(300);
    expect(trade.tradeCents(card("a", "Common"), "reverse", eur(0.1, 8.25))).toBe(825);
    expect(trade.tradeCents(card("base1-26", "Common"), "normal", eur(13.22))).toBe(1322);
    expect(trade.tradeCents(card("a", "Special Illustration Rare"), "normal", eur(1073.36))).toBe(107336);
    expect(trade.tradeCents(card("a", "Common"), "normal", { source: "tcgdex", usd: 5 })).toBeNull();
    expect(trade.tradeCents(card("a", "Common"), "normal", undefined)).toBeNull();
  });

  // ceny jsou jen v prostředí, kde se stáhly (prices.json se necommituje)
  const file = join(__dirname, "../public/data/prices.json");
  it.runIf(existsSync(file))("strop zasáhne jen pár běžných karet", () => {
    const prices = JSON.parse(readFileSync(file, "utf8")).cards as Record<string, CardPrice>;
    const sets = JSON.parse(readFileSync(join(__dirname, "../public/data/sets.json"), "utf8")) as SetInfo[];
    let capped = 0;
    let priced = 0;
    for (const set of sets)
      for (const c of JSON.parse(readFileSync(join(__dirname, `../public/data/${set.id}.json`), "utf8")) as Card[]) {
        const cents = trade.tradeCents(c, "normal", prices[c.id]);
        if (cents === null) continue;
        priced++;
        if (cents < Math.round(prices[c.id].eur! * 100)) capped++;
      }
    expect(capped / priced).toBeLessThan(0.005);
  });
});

describe("směna duplikátů", () => {
  const m = () =>
    market([
      ["me1-1", "Common", eur(0.05)],
      ["me1-2", "Double Rare", eur(1)],
      ["me1-3", "Common"],
      ["me1-9", "Illustration Rare", eur(2)],
      ["me1-10", "Ultra Rare"],
    ]);

  it("nabízí jen kusy navíc s cenou, každé provedení zvlášť", () => {
    own({ "me1-1|normal": 4, "me1-1|reverse": 1, "me1-2|normal": 1, "me1-3|normal": 9, "x-1|normal": 5 });
    expect(trade.listSpares(m()).map((s) => [s.key, s.count, s.cents])).toEqual([["me1-1|normal", 3, 5]]);
  });

  it("nabídka se počítá za polovinu", () => {
    own({ "me1-2|normal": 5 });
    expect(trade.quoteTrade("me1-9", { "me1-2|normal": 3 }, m())).toEqual({ price: 2, value: 1.5, missing: 0.5, progress: 0.75, error: "too_little" });
    expect(trade.quoteTrade("me1-9", { "me1-2|normal": 4 }, m())).toMatchObject({ value: 2, missing: 0, progress: 1, error: null });
  });

  it("vrací kód důvodu, proč směna nejde", () => {
    own({ "me1-1|normal": 3, "me1-2|normal": 9, "me1-3|normal": 9, "me1-9|reverse": 1 });
    const error = (id: string, offer: Offer) => trade.quoteTrade(id, offer, m()).error;
    expect(error("neni", {})).toBe("unknown_card");
    expect(error("me1-9", {})).toBe("already_owned");
    expect(error("me1-10", {})).toBe("no_price");
    own({ "me1-1|normal": 3, "me1-3|normal": 9 });
    expect(error("me1-9", { "me1-1|normal": 0 })).toBe("empty_offer");
    expect(error("me1-9", { "me1-3|normal": 1 })).toBe("offer_no_price");
    for (const n of [3, 4, -1, 1.5, NaN]) expect(error("me1-9", { "me1-1|normal": n })).toBe("not_enough_copies");
    expect(error("me1-9", { "me1-2|normal": 1 })).toBe("not_enough_copies");
    expect(error("me1-9", { "me1-1|normal": 2 })).toBe("too_little");
  });

  it("vybrat za mě: nevezme drahou kartu, když stačí levné, a vrátí zbytečné", () => {
    const mk = market([
      ["a-1", "Common", eur(0.3)],
      ["a-2", "Rare", eur(1)],
      ["a-3", "Double Rare", eur(5)],
      ["w-1", "Rare", eur(0.5)],
      ["w-2", "Double Rare", eur(5.3)],
    ]);
    // 0,30 by bylo navíc: na potřebné 1 € stačí karta za 1 €
    expect(trade.pickOffer("w-1", mk, { "a-1|normal": 2, "a-2|normal": 2, "a-3|normal": 2 })).toEqual({ "a-2|normal": 1 });
    expect(trade.pickOffer("w-2", mk, { "a-1|normal": 2, "a-2|normal": 2, "a-3|normal": 2 })).toBeNull();
  });

  it("neúspěšná směna nic nezmění ani neuloží", () => {
    own({ "me1-1|normal": 3 });
    const before = storage.get(KEY);
    let notified = 0;
    const off = store.subscribe(() => notified++);
    expect(trade.makeTrade("me1-9", { "me1-1|normal": 2 }, m())).toBe("too_little");
    off();
    expect(storage.get(KEY)).toBe(before);
    expect(notified).toBe(0);
  });

  it("počítá s tím, co mezitím uložilo jiné okno", () => {
    own({ "me1-2|normal": 5 });
    const other = JSON.parse(storage.get(KEY)!);
    other.collection["me1-2|normal"] = 2;
    storage.set(KEY, JSON.stringify(other));
    expect(trade.makeTrade("me1-9", { "me1-2|normal": 4 }, m())).toBe("not_enough_copies");
    expect(store.getState().collection).toEqual({ "me1-2|normal": 2 });
  });

  it("zápis do store sám nepustí poslední kus, ani kdyby kontrola chyběla", () => {
    own({ "me1-2|normal": 2 });
    expect(() => store.recordTrade("me1-9", { "me1-2|normal": 2 }, () => {})).toThrow("not_enough_copies");
    expect(store.getState().collection).toEqual({ "me1-2|normal": 2 });
  });

  // 400 kol: na vytíženém počítači nestačí výchozích 5 s
  it("náhodné sbírky: poslední kus zůstane, hodnota stačí, součty a kniha směn sedí", { timeout: 30_000 }, () => {
    const rng = seeded(20261223);
    const int = (max: number) => Math.floor(rng() * max);
    const rarities = ["Common", "Uncommon", "Rare", "Double Rare", "Ultra Rare"];
    let done = 0;
    for (let round = 0; round < 400; round++) {
      const list: [string, string, CardPrice?][] = Array.from({ length: 1 + int(40) }, (_, i) => {
        const rarity = rarities[int(rarities.length)];
        return [`t-${i}`, rarity, rng() < 0.1 ? undefined : eur(0.02 + int(rng() < 0.8 ? 40 : 900) / 100, rng() < 0.5 ? 0.05 + int(200) / 100 : undefined)];
      });
      list.push(["w-1", "Illustration Rare", eur(0.02 + int(3000) / 100)]);
      const mk = market(list);
      const before: Record<string, number> = {};
      for (const [id] of list.slice(0, -1)) {
        if (rng() < 0.8) before[`${id}|normal`] = 1 + int(8);
        if (rng() < 0.4) before[`${id}|reverse`] = 1 + int(4);
      }
      own(before);
      const spares = trade.listSpares(mk);
      const cents = (o: Offer) => Object.entries(o).reduce((a, [k, n]) => a + spares.find((s) => s.key === k)!.cents * n, 0);
      const need = 2 * trade.tradeCents(mk.cards.get("w-1")!, "normal", mk.prices["w-1"])!;
      const offer = trade.pickOffer("w-1", mk);
      if (!offer) {
        // nenašla se jen tehdy, když nestačí ani všechno
        expect(spares.reduce((a, s) => a + s.cents * s.count, 0)).toBeLessThan(need);
        expect(trade.makeTrade("w-1", Object.fromEntries(spares.map((s) => [s.key, s.count])), mk)).toBe(spares.length ? "too_little" : "empty_offer");
        expect(store.getState().collection).toEqual(before);
        continue;
      }
      done++;
      expect(cents(offer)).toBeGreaterThanOrEqual(need);
      // žádný vybraný kus není zbytečný
      for (const key of Object.keys(offer)) expect(cents(offer) - spares.find((s) => s.key === key)!.cents).toBeLessThan(need);

      const pulled = store.pulledCounts();
      expect(trade.makeTrade("w-1", offer, mk)).toBeNull();
      const s = store.getState();
      for (const key of Object.keys(before)) {
        expect(s.collection[key]).toBeGreaterThanOrEqual(1);
        expect(s.collection[key]).toBe(before[key] - (offer[key] ?? 0));
      }
      expect(total(s.collection)).toBe(total(before) - total(offer) + 1);
      expect(s.collection["w-1|normal"]).toBe(1);
      expect(s.traded).toEqual({ out: offer, in: { "w-1|normal": 1 } });
      expect(s.firstSeen["w-1"]).toBeGreaterThan(0);
      expect(store.pulledCounts()).toEqual(pulled);
      expect(trade.makeTrade("w-1", offer, mk)).toBe("already_owned");
    }
    expect(done).toBeGreaterThan(100);
  });
});

describe("měřák štěstí po směně", () => {
  it("vyměněné karty počítá pořád, získané směnou ne", () => {
    const sets = [{ id: "me1", name: "Mega Evolution", series: "Mega Evolution" }] as SetInfo[];
    const mk = market([
      ["me1-2", "Double Rare", eur(1)],
      ["me1-9", "Illustration Rare", eur(1)],
    ]);
    store.importState(JSON.stringify({ version: 1, collection: { "me1-2|normal": 4 }, opened: { me1: 10 } }));
    const before = luck.luckRows(store.getState(), sets, mk.cards);
    expect(before.find((r) => r.rarity === "Double Rare")?.actual).toBe(4);
    expect(trade.makeTrade("me1-9", { "me1-2|normal": 2 }, mk)).toBeNull();
    expect(store.getState().collection).toEqual({ "me1-2|normal": 2, "me1-9|normal": 1 });
    expect(luck.luckRows(store.getState(), sets, mk.cards)).toEqual(before);
    expect(luck.luckRows(store.getState(), sets, mk.cards, "jina")).toEqual([]);
  });
});
