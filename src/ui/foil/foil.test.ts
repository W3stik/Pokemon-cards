import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { packProfile, printsOf, RARITIES } from "../../odds";
import type { Card, Variant } from "../../types";
import { askForMotion } from "../gyro";
import { analyse, MAP_H, MAP_W } from "./analyse";
import { finishOf, hasFoil, isMega, isTera, layoutOf, MATERIALS, RELIEFS } from "./finish";
import { liveliness } from "./renderer";
import { fragmentSource } from "./shader";
import { canvasSize, drawFoil, nextLevel } from "./stage";

const DATA = join(import.meta.dirname, "../../../public/data");
const sets = readdirSync(DATA)
  .filter((f) => f.endsWith(".json") && !/^(sets|prices)/.test(f))
  .map((f) => ({ id: f.slice(0, -5), cards: JSON.parse(readFileSync(join(DATA, f), "utf8")) as Card[] }));
const all = sets.flatMap((s) => s.cards);
const card = (id: string) => {
  const found = all.find((c) => c.id === id);
  if (!found) throw new Error(id);
  return found;
};
const look = (id: string, variant: Variant = "normal") => finishOf(card(id), variant);

describe("volba povrchu", () => {
  it("každá karta každé sady má povrch v každém provedení", () => {
    expect(sets.length).toBeGreaterThan(10);
    const wrong: string[] = [];
    for (const c of all)
      for (const variant of ["normal", "reverse", "pokeball", "masterball"] as const) {
        const f = finishOf(c, variant);
        const numbers = [...f.where, ...f.tune, f.strength, f.dim, f.tint, f.gloss, f.rough];
        if (!MATERIALS.includes(f.material) || !RELIEFS.includes(f.relief) || !numbers.every(Number.isFinite)) wrong.push(`${c.id} ${variant}`);
      }
    expect(wrong).toEqual([]);
  });

  it("každá rarita z tabulky má fólii, kromě běžných karet a starších Rare", () => {
    const plain = new Set(all.filter((c) => !hasFoil(finishOf(c, "normal"))).map((c) => c.rarity));
    expect([...plain].sort()).toEqual(["Basic Energy", "Common", "Rare", "Uncommon"]);
    const seen = new Set(all.map((c) => c.rarity));
    for (const rarity of Object.keys(RARITIES)) if (seen.has(rarity)) expect(finishOf(all.find((c) => c.rarity === rarity)!, "normal")).toBeDefined();
  });

  it("reverse holo má fólii vždy, i u běžné karty", () => {
    for (const { id, cards } of sets) for (const c of cards) for (const v of printsOf(packProfile(id), c.rarity)) if (v !== "normal") expect(hasFoil(finishOf(c, v))).toBe(true);
  });

  it("nerozhoduje jen rarita, ale i druh karty a sada", () => {
    // Double Rare: obyčejná ex, Tera a Mega
    expect(look("sv3pt5-115").material).toBe("pillar");
    expect(isTera(card("sv8-57"))).toBe(true);
    expect(look("sv8-57").material).toBe("ultra");
    expect(isMega(card("me1-60"))).toBe(true);
    expect(look("me1-60").material).toBe("ultra");
    // Rare: Scarlet & Violet, Black Bolt a White Flare, starší sady bez fólie
    expect(look("sv8-11").material).toBe("mirage");
    expect(look("zsv10pt5-33").material).toBe("tinsel");
    expect(look("rsv10pt5-10").material).toBe("tinsel");
    expect(hasFoil(look("swsh7-1"))).toBe(false);
    // hvězdy Base Setu nejsou hvězdy Evolutions
    expect(look("base1-4").material).toBe("starlight");
    expect(look("xy12-11").material).toBe("starburst");
  });

  it("reverse holo se liší podle éry", () => {
    const stamps = [look("sv8-11", "reverse"), look("swsh7-1", "reverse"), look("me2pt5-96", "reverse"), look("xy12-7", "reverse")].map((f) => `${f.material}/${f.stamp ?? ""}`);
    expect(new Set(stamps).size).toBe(4);
    expect(look("sv8pt5-5", "pokeball").stamp).toBe("ball-mosaic");
    expect(look("sv8pt5-5", "masterball").stamp).toBe("masterball-mosaic");
  });

  it("okno sedí i na energiích a reprintech, které mají jiný rámeček", () => {
    for (const id of ["xy12-96", "base1-98", "cel25c-113_A", "cel25c-114_A", "me55c-101"]) expect(layoutOf(card(id)).window).toBeNull();
    for (const id of ["cel25c-15_A2", "cel25c-73_A", "me55c-18"]) expect(layoutOf(card(id)).window).toEqual(layoutOf(card("base1-86")).window);
  });

  it("karta s ilustrací přes celou plochu nemá okno, ostatní ho mají uvnitř karty", () => {
    expect(layoutOf(card("sv3pt5-199")).window).toBeNull();
    for (const c of all) {
      const { window } = layoutOf(c);
      if (!window) continue;
      const [x0, y0, x1, y1] = window;
      expect(x0 > 0 && y0 > 0 && x1 < 1 && y1 < 1 && x0 < x1 && y0 < y1).toBe(true);
    }
  });

  it("pro každý použitý povrch jde složit shader", () => {
    for (const c of all) {
      const { material, relief } = finishOf(c, "normal");
      expect(fragmentSource(material, relief)).toContain("vec3 foil(");
    }
  });
});

describe("kreslení", () => {
  it("v klidu je fólie skoro zhasnutá a s náklonem ožívá", () => {
    expect(liveliness(0, 0)).toBeCloseTo(0.1);
    expect(liveliness(0, 6)).toBeGreaterThan(liveliness(0, 3));
    expect(liveliness(0, 14)).toBeCloseTo(1);
    expect(liveliness(-14, 0)).toBeCloseTo(liveliness(14, 0));
  });

  it("maska najde postavu uprostřed okna a pozadí nechá být", () => {
    const pixels = new Uint8ClampedArray(MAP_W * MAP_H * 4);
    for (let y = 0; y < MAP_H; y++)
      for (let x = 0; x < MAP_W; x++) {
        const figure = Math.hypot(x - MAP_W / 2, y - MAP_H * 0.29) < 18;
        pixels.set(figure ? [220, 60, 40, 255] : [70, 150, 220, 255], (y * MAP_W + x) * 4);
      }
    const map = analyse(pixels, layoutOf(card("sv8-11")));
    const subject = (x: number, y: number) => map[(Math.round(y) * MAP_W + Math.round(x)) * 4 + 1];
    expect(subject(MAP_W / 2, MAP_H * 0.29)).toBeGreaterThan(200);
    expect(subject(MAP_W * 0.12, MAP_H * 0.14)).toBeLessThan(40);
    expect(subject(MAP_W / 2, MAP_H * 0.8)).toBeLessThan(40);
  });

  it("plátno má strop bodů a poměr stran karty", () => {
    const small = canvasSize(330, false, 2, 1);
    expect(small).toEqual({ width: 660, height: 922 });
    const huge = canvasSize(520, true, 3, 1);
    expect(huge.width * huge.height).toBeLessThan(1_705_000);
    expect(canvasSize(0, true, 2, 1).width).toBe(1);
  });

  it("při pomalých snímcích ubírá kvalitu a nakonec kreslení vzdá", () => {
    expect(nextLevel(0, 17)).toBe(0);
    expect(nextLevel(0, 40)).toBe(1);
    expect(nextLevel(1, 40)).toBe(2);
    expect(nextLevel(2, 40)).toBe(2);
    expect(nextLevel(2, 90)).toBeNull();
    // menší plátno pomohlo jen málo nebo vůbec: brzdí něco jiného, ostrost se vrátí
    expect(nextLevel(1, 25, 26)).toBe(0);
    expect(nextLevel(1, 18, 30)).toBe(1);
  });
});

describe("bez WebGL a bez gyroskopu", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("karta zůstane na CSS vrstvách", () => {
    const getContext = vi.fn(() => null);
    vi.stubGlobal("document", { createElement: () => ({ getContext, setAttribute() {} }) });
    const host = {} as HTMLElement;
    expect(drawFoil(host, card("sv8-57"), "normal", { body: true })).toBeNull();
    // podruhé už se to nezkouší
    expect(drawFoil(host, card("sv8-57"), "normal", { body: true })).toBeNull();
    expect(getContext).toHaveBeenCalledTimes(1);
  });

  it("o náklon požádá jednou a odmítnutí si zapamatuje", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    const requestPermission = vi.fn(async () => "denied" as const);
    vi.stubGlobal("DeviceOrientationEvent", { requestPermission });
    askForMotion();
    askForMotion();
    await Promise.resolve();
    await Promise.resolve();
    expect(requestPermission).toHaveBeenCalledTimes(1);
    // další návštěva: stránka se načte znovu, odpověď zůstala
    const again = await import("../gyro");
    again.askForMotion();
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });
});
