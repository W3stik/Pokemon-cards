import { describe, expect, it, vi } from "vitest";
import type { Tier } from "../reveal";
import { chargeChord, chargePulses, GOD_PHRASE, inKey, phraseFor } from "./music";
import { createSampleBank, levelGain, pickVariant, REF_RMS, type SampleConfig, soundStart } from "./samples";
import { ripTeeth } from "./sounds";
import { LIMITS, type Span, toStop } from "./voices";

const TIERS: Tier[] = [0, 1, 2, 3, 4];

describe("motiv podle rarity", () => {
  const notes = TIERS.map((t) => phraseFor(t).melody.map((n) => n.midi));

  it("s raritou roste a vždy začíná stejně", () => {
    for (let t = 1; t < notes.length; t++) {
      expect(notes[t].length).toBeGreaterThan(notes[t - 1].length);
      expect(notes[t].slice(0, notes[t - 1].length)).toEqual(notes[t - 1]);
    }
    const god = GOD_PHRASE.melody.map((n) => n.midi);
    expect(god.slice(0, notes[4].length)).toEqual(notes[4]);
    expect(god.length).toBeGreaterThan(notes[4].length);
  });

  it("běžná karta má jen náznak: jeden tón bez akordu", () => {
    expect(notes[0]).toHaveLength(1);
    expect(phraseFor(0).chords).toHaveLength(0);
  });

  it("všechno zní v D dur a delší fráze končí doma na D", () => {
    for (const p of [...TIERS.map(phraseFor), GOD_PHRASE]) {
      for (const n of p.melody) expect(inKey(n.midi)).toBe(true);
      for (const c of p.chords) for (const m of [...c.notes, c.bass]) expect(inKey(m)).toBe(true);
      if (p.chords.length) expect(p.chords[p.chords.length - 1].bass % 12).toBe(2);
    }
  });

  it("trvá tím déle, čím je karta vzácnější", () => {
    const length = TIERS.map((t) => phraseFor(t).end * phraseFor(t).beat);
    expect([...length].sort((a, b) => a - b)).toEqual(length);
  });
});

describe("nabití", () => {
  it("úhozy se vejdou do jakékoli délky, zrychlují a stoupají k C#", () => {
    for (const tier of [1, 2, 3, 4]) {
      for (const seconds of [0.2, 0.52, 1.05, 2, 6]) {
        const p = chargePulses(tier, seconds);
        expect(p.length).toBeLessThanOrEqual(14);
        expect(p[0].at).toBe(0);
        expect(p[p.length - 1].at).toBeLessThan(1);
        const gaps = p.slice(1).map((n, i) => n.at - p[i].at);
        for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1]);
        for (let i = 1; i < p.length; i++) expect(p[i].midi).toBeGreaterThanOrEqual(p[i - 1].midi);
        expect(p[p.length - 1].midi % 12).toBe(1);
        for (const n of p) expect(inKey(n.midi)).toBe(true);
      }
    }
  });

  it("akord stojí na A a s raritou houstne", () => {
    const sizes = [1, 2, 3, 4].map((t) => chargeChord(t).length);
    expect(sizes).toEqual([2, 3, 4, 5]);
    expect(chargeChord(4)[0] % 12).toBe(9);
    expect(chargeChord(9)).toEqual(chargeChord(4));
  });
});

describe("trhání prstem", () => {
  it("počet zoubků nezávisí na tom, po jak malých kouscích se trhá", () => {
    const total = (steps: number) => {
      let carry = 0;
      let sum = 0;
      for (let i = 0; i < steps; i++) {
        const r = ripTeeth(carry, 1 / steps);
        carry = r.carry;
        sum += r.teeth;
      }
      return sum;
    };
    expect(Math.abs(total(10) - total(300))).toBeLessThanOrEqual(1);
  });

  it("snese záporný i příliš velký posun", () => {
    expect(ripTeeth(0, -1).teeth).toBe(0);
    expect(ripTeeth(0, 5)).toEqual(ripTeeth(0, 1));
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

describe("nahrávky", () => {
  const config = (part: Partial<SampleConfig>): SampleConfig => ({ tear: [], foil: [], rip: [], swipe: [], deal: [], flip: [], ...part });
  const tone = Float32Array.from({ length: 4800 }, (_, i) => (i < 480 ? 0 : 0.5 * Math.sin(i / 5)));
  const ctx = {
    decodeAudioData: async (b: ArrayBuffer) => {
      if (!b.byteLength) throw new Error("nejde dekódovat");
      return { sampleRate: 48000, duration: 0.1, getChannelData: () => tone };
    },
  } as unknown as BaseAudioContext;
  const response = (bytes: number, status = 200) => new Response(new Uint8Array(bytes), { status });
  const url = (file: string) => file;

  it("varianta se neopakuje dvakrát po sobě a vystřídají se všechny", () => {
    const seen = new Set<number>();
    let last = -1;
    for (let i = 0; i < 200; i++) {
      const next = pickVariant(4, last);
      expect(next).not.toBe(last);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(4);
      seen.add((last = next));
    }
    expect(seen.size).toBe(4);
    expect(pickVariant(0, -1)).toBe(-1);
    expect(pickVariant(1, 0)).toBe(0);
    expect(pickVariant(3, 1, () => 0.9999999)).toBe(2);
  });

  it("bez nastavených souborů nic nestahuje", async () => {
    const fetch = vi.fn();
    const bank = createSampleBank(config({}), { fetch, url });
    await bank.load(ctx);
    expect(fetch).not.toHaveBeenCalled();
    expect(bank.pick("tear")).toBeNull();
  });

  it("hraje syntézu, dokud se nahrávka stahuje, pak nahrávku", async () => {
    let done!: (r: Response) => void;
    const fetch = vi.fn(() => new Promise<Response>((resolve) => (done = resolve)));
    const bank = createSampleBank(config({ tear: [{ file: "a.wav" }] }), { fetch, url });
    const loading = bank.load(ctx);
    void bank.load(ctx);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(bank.pick("tear")).toBeNull();
    done(response(4));
    await loading;
    expect(bank.pick("tear")?.offset).toBeGreaterThan(0);
    await bank.load(ctx);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("chybějící a poškozený soubor vynechá, ostatní hrají", async () => {
    const files: Record<string, () => Response> = { "ok.wav": () => response(4), "404.wav": () => response(4, 404), "bad.wav": () => response(0) };
    const bank = createSampleBank(config({ rip: [{ file: "404.wav" }, { file: "ok.wav" }, { file: "bad.wav" }], foil: [{ file: "404.wav" }] }), {
      fetch: async (u) => files[u](),
      url,
    });
    await bank.load(ctx);
    expect(bank.pick("foil")).toBeNull();
    expect(bank.pick("rip")).not.toBeNull();
    expect(bank.pick("rip")).not.toBeNull();
  });

  it("offline to nezkouší při každém klepnutí, ale až za minutu", async () => {
    let time = 0;
    let online = false;
    const fetch = vi.fn(async () => {
      if (!online) throw new TypeError("Failed to fetch");
      return response(4);
    });
    const bank = createSampleBank(config({ tear: [{ file: "a.wav" }] }), { fetch, url, now: () => time });
    await bank.load(ctx);
    await bank.load(ctx);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(bank.pick("tear")).toBeNull();
    online = true;
    time = 61_000;
    await bank.load(ctx);
    expect(bank.pick("tear")).not.toBeNull();
  });

  it("přeskočí ticho na začátku a srovná hlasitost", () => {
    const start = soundStart(tone, 48000);
    expect(start).toBeGreaterThan(350);
    expect(start).toBeLessThan(480);
    expect(soundStart(new Float32Array(10), 48000)).toBe(0);
    const quiet = tone.map((v) => v * 0.2);
    expect(levelGain(quiet, 48000)).toBeCloseTo(levelGain(tone, 48000) * 5, 1);
    expect(levelGain(tone, 48000) * 0.5 * Math.SQRT1_2).toBeCloseTo(REF_RMS, 2);
    expect(levelGain(new Float32Array(100), 48000)).toBe(0);
  });
});
