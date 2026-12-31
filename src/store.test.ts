import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Card } from "./types";

// Úložiště prohlížeče v paměti; store se načte až potom (dynamický import).
const storage = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => void storage.set(k, String(v)),
  removeItem: (k: string) => void storage.delete(k),
  clear: () => storage.clear(),
  key: (i: number) => [...storage.keys()][i] ?? null,
  get length() {
    return storage.size;
  },
} as Storage;

const KEY = "pokemon-packs:state:v1";
let store: typeof import("./store");

beforeAll(async () => {
  store = await import("./store");
});

beforeEach(() => store.resetState());

describe("záloha sbírky", () => {
  it("odmítne soubor, který není záloha", () => {
    expect(() => store.parseBackup("nesmysl")).toThrow("chybný JSON");
    expect(() => store.parseBackup("[]")).toThrow("Soubor neobsahuje zálohu sbírky");
    expect(() => store.parseBackup(JSON.stringify({ version: 2, collection: {} }))).toThrow();
  });

  it("z poškozené zálohy převezme jen platné položky", () => {
    const backup = store.parseBackup(
      JSON.stringify({
        version: 1,
        packs: { me1: 2, me2: -1, me3: "5" },
        collection: { "me1-1|normal": 3, "me1-2|holo": 1, "me1-3|reverse": 0, bez: 1 },
        firstSeen: { "me1-1": 1700000000000, "me1-2": "včera" },
        opened: [],
        history: [{ setId: "me1", at: 1, cards: [{ id: "me1-1", variant: "normal" }] }, { setId: "me1" }],
        shelf: { me1: [{ cards: [{ id: "me1-1", variant: "normal" }] }, { cards: [{ id: 5 }] }] },
        sealed: { me1: [1, 2, 3].map(() => ({ cards: [{ id: "me1-1", variant: "normal" }] })), me2: [{ cards: [] }] },
      }),
    );
    expect(backup.packs).toEqual({ me1: 2 });
    expect(backup.collection).toEqual({ "me1-1|normal": 3 });
    expect(backup.firstSeen).toEqual({ "me1-1": 1700000000000 });
    expect(backup.opened).toEqual({});
    expect(backup.history).toHaveLength(1);
    expect(backup.shelf.me1).toHaveLength(1);
    // Vybraných balíčků nesmí být víc než neotevřených.
    expect(backup.sealed).toEqual({ me1: backup.sealed.me1 });
    expect(backup.sealed.me1).toHaveLength(2);
  });

  it("import nahradí celou sbírku", () => {
    store.addPacks("me1", 5);
    store.importState(JSON.stringify({ version: 1, collection: { "me2-1|reverse": 2 } }));
    expect(store.getState().packs).toEqual({});
    expect(store.getState().collection).toEqual({ "me2-1|reverse": 2 });
    expect(store.stateSummary()).toEqual({ cards: 2, packs: 0 });
  });
});

describe("god packy ve statistikách", () => {
  const card = (id: string, rarity: string): Card => ({
    id,
    name: id,
    number: 1,
    rarity,
    supertype: "Pokémon",
    subtypes: [],
    types: [],
    hp: null,
    artist: null,
    img: "",
    imgLarge: "",
  });

  it("otevřený god pack se započítá a označí v historii", () => {
    store.addPacks("me2pt5", 2);
    const god = Array.from({ length: 10 }, (_, i) => ({ card: card(`me2pt5-${200 + i}`, "Illustration Rare"), variant: "normal" as const }));
    store.recordOpening("me2pt5", god);
    store.recordOpening("me2pt5", [{ card: card("me2pt5-1", "Common"), variant: "normal" }, ...god.slice(1)]);
    expect(store.getState().godPacks).toEqual({ me2pt5: 1 });
    expect(store.getState().history.map((h) => h.god ?? false)).toEqual([false, true]);
    // přežije uložení a načtení zálohy
    expect(store.parseBackup(store.exportState()).godPacks).toEqual({ me2pt5: 1 });
  });
});

describe("Síň slávy a hromadné otevírání", () => {
  const card = (id: string, rarity: string): Card => ({
    id, name: id, number: 1, rarity, supertype: "Pokémon", subtypes: [], types: [], hp: null, artist: null, img: "", imgLarge: "",
  });
  const god = Array.from({ length: 10 }, (_, i) => ({ card: card(`me2pt5-${200 + i}`, "Illustration Rare"), variant: "normal" as const }));
  const normal = [{ card: card("me1-1", "Common"), variant: "normal" as const }, { card: card("me1-177", "Special Illustration Rare"), variant: "normal" as const }];

  it("ukládá natrvalo jen god packy", () => {
    store.addPacks("me2pt5", 40);
    store.recordOpening("me2pt5", normal);
    store.recordOpening("me2pt5", god);
    for (let i = 0; i < 35; i++) store.recordOpening("me2pt5", normal);
    expect(store.getState().history).toHaveLength(30);
    expect(store.getState().hallOfFame).toHaveLength(1);
    expect(store.getState().hallOfFame[0].god).toBe(true);
    expect(store.parseBackup(store.exportState()).hallOfFame).toHaveLength(1);
  });

  it("starší záznamy Síně slávy bez god packu se při načtení zahodí", () => {
    const backup = store.parseBackup(
      JSON.stringify({
        version: 1,
        collection: {},
        hallOfFame: [
          { setId: "me1", at: 2, cards: [{ id: "me1-177", variant: "normal" }] },
          { setId: "me2pt5", at: 1, cards: [{ id: "me2pt5-200", variant: "normal" }], god: true },
        ],
      }),
    );
    expect(backup.hallOfFame.map((r) => r.at)).toEqual([1]);
  });

  it("Otevřít vše zapíše všechny balíčky jedním uložením se stejným výsledkem", () => {
    store.addPacks("me1", 5);
    const writes = { n: 0 };
    const orig = localStorage.setItem;
    localStorage.setItem = (k: string, v: string) => (writes.n++, orig.call(localStorage, k, v));
    const fresh = store.recordOpenings("me1", [normal, normal, normal]);
    localStorage.setItem = orig;
    expect(writes.n).toBe(1);
    expect(fresh[0].size).toBe(2);
    expect(fresh[1].size).toBe(0);
    expect(store.getState().packs.me1).toBe(2);
    expect(store.getState().opened.me1).toBe(3);
    expect(store.getState().collection["me1-177|normal"]).toBe(3);
    // každý balíček má vlastní čas
    expect(new Set(store.getState().history.slice(0, 3).map((r) => r.at)).size).toBe(3);
  });
});

describe("více oken", () => {
  it("změna nepřepíše to, co mezitím uložilo jiné okno", () => {
    store.addPacks("me1", 1);
    // Jiné okno mezitím otevřelo balíček a uložilo kartu.
    const other = JSON.parse(storage.get(KEY)!);
    other.collection["me1-7|normal"] = 1;
    storage.set(KEY, JSON.stringify(other));

    store.addPacks("me2", 3);
    expect(store.getState().collection["me1-7|normal"]).toBe(1);
    expect(store.getState().packs).toEqual({ me1: 1, me2: 3 });
  });

  it("nepovedené uložení se pozná a po uvolnění místa se zase uloží", () => {
    const orig = localStorage.setItem;
    let notified = 0;
    const off = store.subscribe(() => notified++);
    localStorage.setItem = () => {
      throw new DOMException("plné úložiště", "QuotaExceededError");
    };
    store.addPacks("me1", 2);
    expect(store.storageFailed()).toBe(true);
    expect(store.getState().packs.me1).toBe(2); // hra běží dál ze stavu v paměti
    expect(notified).toBe(1);
    localStorage.setItem = orig;
    store.addPacks("me1", 1);
    off();
    expect(store.storageFailed()).toBe(false);
    expect(JSON.parse(storage.get(KEY)!).packs.me1).toBe(3);
  });

  it("poškozený zápis v úložišti hru nerozbije", () => {
    store.addPacks("me1", 1);
    storage.set(KEY, "{rozbité");
    store.addPacks("me1", 1);
    expect(store.getState().packs.me1).toBe(2);
  });
});

describe("Moje karty (naskenované skutečné karty)", () => {
  it("přidává a ubírá kusy podle provedení, nulový počet se smaže", () => {
    store.addReal("sv08-057", "normal");
    store.addReal("sv08-057", "normal");
    store.addReal("sv08-057", "reverse");
    expect(store.realCounts("sv08-057")).toEqual({ normal: 2, reverse: 1 });
    store.addReal("sv08-057", "reverse", -1);
    store.addReal("sv08-057", "normal", -5);
    expect(store.getState().real).toEqual({});
  });

  it("jsou součástí zálohy i souhrnu a s herní sbírkou se nemíchají", () => {
    store.addReal("base1-4", "normal", 3);
    const backup = store.parseBackup(store.exportState());
    expect(backup.real).toEqual({ "base1-4|normal": 3 });
    expect(backup.collection).toEqual({});
    expect(store.stateSummary().cards).toBe(3);
    // záloha ze starší verze bez Mých karet a poškozené položky
    expect(store.parseBackup(JSON.stringify({ version: 1, collection: {} })).real).toEqual({});
    expect(store.parseBackup(JSON.stringify({ version: 1, collection: {}, real: { "x-1|normal": 2, "x-2|holo": 1, "x-3|reverse": -1 } })).real).toEqual({ "x-1|normal": 2 });
  });
});

describe("nová pole stavu a starší zálohy", () => {
  // stav tak, jak ho ukládala verze před směnou a vitrínou
  const old = {
    version: 1,
    packs: { me1: 2 },
    collection: { "me1-1|normal": 3, "me1-2|reverse": 1 },
    firstSeen: { "me1-1": 1700000000000, "me1-2": 1700000000001 },
    opened: { me1: 4 },
    godPacks: { me2pt5: 1 },
    history: [{ setId: "me1", at: 5, cards: [{ id: "me1-1", variant: "normal" }] }],
    hallOfFame: [{ setId: "me2pt5", at: 4, cards: [{ id: "me2pt5-200", variant: "normal" }], god: true }],
    shelf: { me1: [{ cards: [{ id: "me1-1", variant: "normal" }] }] },
    sealed: { me1: [{ cards: [{ id: "me1-2", variant: "reverse" }] }] },
    real: { "sv08-057|normal": 2 },
  };

  it("stará záloha se načte beze změny, nová pole jsou prázdná", () => {
    expect(store.parseBackup(JSON.stringify(old))).toEqual({ ...old, traded: { out: {}, in: {} }, showcase: [], stand: null });
  });

  it("pole z novější verze přežijí načtení, změnu i zálohu", () => {
    store.importState(JSON.stringify({ ...old, wishes: { "me1-9": 1 }, note: "text", flag: false }));
    store.addPacks("me1", 1);
    expect(JSON.parse(storage.get(KEY)!)).toMatchObject({ wishes: { "me1-9": 1 }, note: "text", flag: false, packs: { me1: 3 } });
    expect(store.parseBackup(store.exportState())).toMatchObject({ wishes: { "me1-9": 1 }, note: "text" });
  });

  it("neznámá pole předchozí sbírky po nahrazení ani smazání nezůstanou", () => {
    store.importState(JSON.stringify({ ...old, wishes: { "me1-9": 1 } }));
    store.importState(JSON.stringify(old));
    expect(store.getState()).not.toHaveProperty("wishes");
    store.importState(JSON.stringify({ ...old, wishes: { "me1-9": 1 } }));
    store.resetState();
    expect(store.getState()).not.toHaveProperty("wishes");
  });

  it("příliš velké nebo podivné neznámé pole se vynechá, sbírka zůstane", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    const s = store.sanitize({ ...old, big: "x".repeat(300_000), cyclic, fn: () => 1, ok: [1] });
    expect(s).toEqual({ ...old, traded: { out: {}, in: {} }, showcase: [], stand: null, ok: [1] });
    const proto = store.parseBackup('{"version":1,"collection":{},"__proto__":{"polluted":1}}');
    expect((proto as unknown as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("z knihy směn převezme jen platné položky", () => {
    const s = store.sanitize({ ...old, traded: { out: { "me1-1|normal": 2, "me1-1": 1, "me1-3|normal": -1 }, in: "x" } });
    expect(s.traded).toEqual({ out: { "me1-1|normal": 2 }, in: {} });
    expect(store.pulledCounts(s)).toEqual({ "me1-1|normal": 5, "me1-2|reverse": 1 });
  });
});

describe("vitrína", () => {
  const game = { from: "game" as const, id: "me1-1", variant: "normal" as const };
  const real = { from: "real" as const, id: "sv08-057", variant: "normal" as const };
  beforeEach(() =>
    store.importState(JSON.stringify({ version: 1, collection: { "me1-1|normal": 1, "me1-2|reverse": 1 }, real: { "sv08-057|normal": 1 } })),
  );
  const page = () => store.getState().showcase.map((c) => [c.slot, c.id]);

  it("vystaví jen kartu, kterou hráč má, a na platné místo", () => {
    expect(store.setShowcase(4, game)).toBe(true);
    expect(store.setShowcase(0, real)).toBe(true);
    expect(store.setShowcase(1, { ...game, variant: "reverse" })).toBe(false);
    expect(store.setShowcase(1, { ...real, from: "game" })).toBe(false);
    for (const slot of [-1, 9, 1.5]) expect(store.setShowcase(slot, game)).toBe(false);
    expect(store.getState().showcase).toEqual([{ slot: 0, ...real }, { slot: 4, ...game }]);
  });

  it("stejná karta je na stránce jednou, obsazené místo se nahradí nebo prohodí", () => {
    store.setShowcase(0, game);
    store.setShowcase(3, game);
    expect(page()).toEqual([[3, "me1-1"]]);
    store.setShowcase(3, real);
    expect(page()).toEqual([[3, "sv08-057"]]);
    store.setShowcase(5, game);
    store.moveShowcase(5, 3);
    expect(page()).toEqual([[3, "me1-1"], [5, "sv08-057"]]);
    store.moveShowcase(3, 8);
    store.moveShowcase(1, 2);
    expect(page()).toEqual([[5, "sv08-057"], [8, "me1-1"]]);
    store.removeShowcase(8);
    expect(page()).toEqual([[5, "sv08-057"]]);
  });

  it("karta, kterou hráč už nemá, z vitríny zmizí", () => {
    store.setShowcase(0, game);
    store.setShowcase(1, real);
    store.addReal("sv08-057", "normal", -1);
    expect(page()).toEqual([[0, "me1-1"]]);
  });

  it("ze zálohy převezme jen platná místa", () => {
    const s = store.sanitize({
      version: 1,
      collection: { "me1-1|normal": 1, "me1-2|reverse": 1 },
      showcase: [
        { slot: 7, from: "game", id: "me1-2", variant: "reverse" },
        { slot: 2, ...game },
        { slot: 2, from: "game", id: "me1-2", variant: "reverse" },
        { slot: 3, ...game },
        { slot: 4, ...real },
        { slot: 12, ...game },
        "x",
      ],
    });
    expect(s.showcase).toEqual([{ slot: 2, ...game }, { slot: 7, from: "game", id: "me1-2", variant: "reverse" }]);
  });
});
