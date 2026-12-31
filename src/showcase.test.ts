import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

const storage = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => void storage.set(k, String(v)),
  removeItem: (k: string) => void storage.delete(k),
} as Storage;
// data aplikace z disku místo sítě
globalThis.fetch = (async (url: string) => {
  const path = String(url).replace(/^.*?data\/|\?.*$/g, "");
  return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(join(__dirname, "../public/data", path), "utf8")) } as Response;
}) as unknown as typeof fetch;

let showcase: typeof import("./showcase");
let store: typeof import("./store");
beforeAll(async () => {
  store = await import("./store");
  showcase = await import("./showcase");
});

describe("karty pro vitrínu", () => {
  it("dohledá karty ze hry i skutečné a nabídne ty, které vystavené nejsou", async () => {
    store.importState(JSON.stringify({ version: 1, collection: { "sv8-57|normal": 1, "sv8-1|reverse": 1, "me55c-4|normal": 1 }, real: { "base1-4|normal": 1, "x-1|normal": 1 } }));
    store.setShowcase(2, { from: "game", id: "sv8-57", variant: "normal" });
    store.setShowcase(8, { from: "real", id: "base1-4", variant: "normal" });
    store.setShowcase(0, { from: "real", id: "x-1", variant: "normal" });
    const page = await showcase.loadShowcase();
    expect(page).toHaveLength(9);
    expect(page[0]).toBeNull(); // kartu, kterou data neznají, nejde ukázat
    expect(page[2]).toMatchObject({ from: "game", setName: "Surging Sparks", card: { id: "sv8-57" } });
    expect(page[8]).toMatchObject({ from: "real", name: "Charizard", real: { id: "base1-4" } });
    expect((await showcase.showcaseChoices("game")).map((c) => c.id).sort()).toEqual(["me55c-4", "sv8-1"]);
    expect(await showcase.showcaseChoices("real")).toEqual([]);
  });

  it("sbírka s vitrínou se načte i při dalším spuštění", async () => {
    store.importState(JSON.stringify({ version: 1, collection: { "sv8-57|normal": 1 } }));
    store.setShowcase(4, { from: "game", id: "sv8-57", variant: "normal" });
    vi.resetModules();
    const again = await import("./store");
    expect(again.getState().collection).toEqual({ "sv8-57|normal": 1 });
    expect(again.getState().showcase).toHaveLength(1);
  });
});
