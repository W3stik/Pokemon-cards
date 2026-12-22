import { existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { ripStep, VARIANTS } from "./events";
import { codecDelay, createLibrary, pickVariant } from "./player";
import { MARK, SPRITES } from "./sprite";
import { LIMITS, type Span, toStop } from "./voices";

const RATE = 48000;
/** Soubor, ve kterém dekodér posunul značku o `delay` sekund. */
const decoded = (delay = 0) => {
  const data = new Float32Array(RATE);
  data.fill(0.7, Math.round((MARK + delay) * RATE), Math.round((MARK + delay) * RATE) + 300);
  return data;
};

describe("hotové zvuky", () => {
  const names = SPRITES.flatMap((s) => Object.keys(s.at));

  it("každá událost má svůj zvuk", () => {
    const wanted = [
      ...Object.entries(VARIANTS).flatMap(([kind, n]) => Array.from({ length: n }, (_, i) => `${kind}${i}`)),
      ...[0, 1, 2, 3, 4].map((t) => `hit${t}`),
      ...[1, 2, 3, 4].map((t) => `swell${t}`),
      "deal", "flip", "god", "pick", "added",
    ];
    expect([...names].sort()).toEqual(wanted.sort());
  });

  it("soubory existují a výřezy se nepřekrývají", () => {
    for (const { file, at } of SPRITES) {
      expect(existsSync(`public/sfx/${file}`)).toBe(true);
      let end = MARK;
      for (const [start, seconds] of Object.values(at)) {
        expect(start).toBeGreaterThan(end);
        end = start + seconds;
      }
    }
  });

  it("čím vzácnější karta, tím delší zvuk", () => {
    const at = Object.assign({}, ...SPRITES.map((s) => s.at)) as Record<string, readonly [number, number]>;
    const length = ["hit0", "hit1", "hit2", "hit3", "hit4", "god"].map((n) => at[n][1]);
    for (let i = 1; i < length.length; i++) expect(length[i]).toBeGreaterThan(length[i - 1]);
  });
});

describe("knihovna zvuků", () => {
  const url = (file: string) => file;
  const ctx = {
    decodeAudioData: async (b: ArrayBuffer) => {
      if (!b.byteLength) throw new Error("nejde dekódovat");
      const data = decoded(0.02);
      return { sampleRate: RATE, getChannelData: () => data };
    },
  } as unknown as BaseAudioContext;
  const ok = () => new Response(new Uint8Array(4));

  it("srovná zpoždění dekodéru podle značky", () => {
    expect(codecDelay(decoded(0), RATE)).toBeCloseTo(0, 4);
    expect(codecDelay(decoded(0.0464), RATE)).toBeCloseTo(0.0464, 3);
    expect(codecDelay(decoded(-0.02), RATE)).toBeCloseTo(-0.02, 3);
    expect(codecDelay(new Float32Array(RATE), RATE)).toBe(0);
  });

  it("stáhne každý soubor jednou a do té doby mlčí", async () => {
    const fetch = vi.fn(async () => ok());
    const lib = createLibrary({ fetch, url });
    expect(lib.get("hit4")).toBeNull();
    await Promise.all([lib.load(ctx), lib.load(ctx)]);
    await lib.load(ctx);
    expect(fetch).toHaveBeenCalledTimes(SPRITES.length);
    const sprite = SPRITES.find((s) => "hit4" in s.at)!;
    expect(lib.get("hit4")!.offset).toBeCloseTo(sprite.at.hit4[0] + 0.02, 3);
    expect(lib.get("nic")).toBeNull();
  });

  it("offline to nezkouší při každém klepnutí, ale až za minutu", async () => {
    let time = 0;
    let online = false;
    const fetch = vi.fn(async () => {
      if (!online) throw new TypeError("Failed to fetch");
      return ok();
    });
    const lib = createLibrary({ fetch, url, now: () => time });
    await lib.load(ctx);
    await lib.load(ctx);
    expect(fetch).toHaveBeenCalledTimes(SPRITES.length);
    online = true;
    time = 61_000;
    await lib.load(ctx);
    expect(lib.get("swipe0")).not.toBeNull();
  });

  it("chybějící a poškozený soubor nevadí ostatním", async () => {
    for (const bad of [() => new Response("", { status: 404 }), () => new Response(new Uint8Array(0))]) {
      const lib = createLibrary({ fetch: async (u) => (u === SPRITES[0].file ? bad() : ok()), url });
      await lib.load(ctx);
      expect(lib.get(Object.keys(SPRITES[0].at)[0])).toBeNull();
      expect(lib.get(Object.keys(SPRITES[1].at)[0])).not.toBeNull();
    }
  });
});

describe("varianty a trhání prstem", () => {
  it("varianta se neopakuje dvakrát po sobě a vystřídají se všechny", () => {
    const seen = new Set<number>();
    let last = -1;
    for (let i = 0; i < 200; i++) {
      const next = pickVariant(4, last);
      expect(next).not.toBe(last);
      seen.add((last = next));
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
    expect(pickVariant(3, 1, () => 0.9999999)).toBe(2);
  });

  it("počet zapraskání nezávisí na tom, po jak malých kouscích se trhá", () => {
    const total = (steps: number) => {
      let carry = 0;
      let n = 0;
      for (let i = 0; i < steps; i++) {
        const r = ripStep(carry, 1 / steps);
        carry = r.carry;
        if (r.play) n++;
      }
      return n;
    };
    expect(Math.abs(total(20) - total(300))).toBeLessThanOrEqual(1);
    expect(ripStep(0, -1)).toEqual({ play: false, carry: 0 });
    expect(ripStep(0, 5)).toEqual(ripStep(0, 1));
  });
});

describe("strop znějících zvuků", () => {
  const span = (group: Span["group"], start: number, end = 10): Span => ({ group, start, end });

  it("vytlačí nejstarší zvuk stejné skupiny, ostatních si nevšímá", () => {
    const cards = Array.from({ length: LIMITS.card }, (_, i) => span("card", i * 0.1));
    const music = span("music", 0);
    expect(toStop([music, ...cards], "card", 1)).toEqual([cards[0]]);
    expect(toStop([music, ...cards.slice(1)], "card", 1)).toEqual([]);
  });

  it("doznělé a už tlumené zvuky místo nezabírají", () => {
    expect(toStop([span("music", 0, 0.5)], "music", 1)).toEqual([]);
    expect(toStop([{ ...span("music", 0), stopped: true }], "music", 1)).toEqual([]);
  });
});
