// Zvuky jednotlivých událostí, poskládané z nástrojů (synth.ts) a not (music.ts).
import type { Tier } from "../reveal";
import { defer, type Engine, voice } from "./engine";
import { chargeChord, chargePulses, GOD_PHRASE, type Phrase, phraseFor } from "./music";
import { any, clip, drum, mallet, pad, pop, rand, shimmer, slice } from "./synth";
import { CHARGE_FADE } from "./voices";

/** Kolik zoubků má trhaný okraj přes celou šířku balíčku. */
const TEETH = 64;

/** Kolik zoubků prasklo, když trhlina postoupila o `amount`; zbytek se přenese do příště. */
export function ripTeeth(carry: number, amount: number): { teeth: number; carry: number } {
  const sum = carry + Math.min(1, Math.max(0, amount)) * TEETH;
  return { teeth: Math.floor(sum), carry: sum - Math.floor(sum) };
}

interface Style {
  melody: number;
  pad: number;
  drum: number;
  shimmer: number;
  /** Jak dlouho drží poslední akord a jak dlouho pak doznívá (s). */
  hold: number;
  release: number;
  sparkle: number;
}

const STYLE: Record<Tier | "god", Style> = {
  0: { melody: 0.1, pad: 0, drum: 0, shimmer: 0, hold: 0, release: 0.4, sparkle: 0 },
  1: { melody: 0.125, pad: 0, drum: 0, shimmer: 0, hold: 0.1, release: 0.6, sparkle: 0 },
  2: { melody: 0.125, pad: 0.055, drum: 0.1, shimmer: 0, hold: 0.35, release: 1.1, sparkle: 2 },
  3: { melody: 0.13, pad: 0.066, drum: 0.125, shimmer: 0.02, hold: 0.6, release: 1.5, sparkle: 4 },
  4: { melody: 0.15, pad: 0.088, drum: 0.16, shimmer: 0.03, hold: 0.9, release: 2, sparkle: 6 },
  god: { melody: 0.165, pad: 0.1, drum: 0.18, shimmer: 0.034, hold: 1.1, release: 2.2, sparkle: 8 },
};

/** Zahraje frázi: melodie na paličky, pod ní plocha, na změnách akordu měkký buben. */
function perform(e: Engine, t: number, phrase: Phrase, s: Style) {
  const at = (beats: number) => t + beats * phrase.beat;
  const v = voice(e, "music", t, phrase.end * phrase.beat + s.hold + s.release + 1);
  const last = phrase.melody.length - 1;

  const note = (i: number) => {
    const n = phrase.melody[i];
    // drobné nepřesnosti hráče; první tón je přesný, sedí na světelný efekt
    const start = at(n.at) + (i ? rand(-0.005, 0.005) : 0);
    const vol = s.melody * n.vel * rand(0.93, 1.05);
    const o = { pan: -0.22 + (0.44 * i) / Math.max(1, last), ring: i === last ? 0.6 : 0.42 };
    mallet(e, v, n.midi, start, vol, o);
    // od SIR výš melodii podpírá spodní oktáva
    if (s.shimmer) mallet(e, v, n.midi - 12, start, vol * 0.45, { ...o, pan: -o.pan, plain: true });
  };

  const chord = (i: number) => {
    const c = phrase.chords[i];
    const next = phrase.chords[i + 1];
    const len = next ? (next.at - c.at) * phrase.beat : s.hold;
    pad(e, v, c.notes, at(c.at), len, {
      vol: s.pad,
      attack: i ? 0.09 : 0.05,
      release: next ? 0.35 : s.release,
      top: 1700,
      topTo: next ? 1900 : 1100,
    });
    drum(e, v, c.bass, at(c.at), s.drum * (i === 0 || !next ? 1 : 0.5), next ? 0.22 : 0.32);
    if (s.shimmer && (i === 0 || !next)) shimmer(e, v, at(c.at), next ? 1.1 : 1.8, s.shimmer);
  };

  phrase.melody.forEach((n, i) => defer(e, v, at(n.at), () => note(i)));
  phrase.chords.forEach((c, i) => defer(e, v, at(c.at), () => chord(i)));
  // pár vysokých tónů do doznění, vždy z pentatoniky D dur a velmi tiše
  for (let i = 0; i < s.sparkle; i++) {
    const when = at(phrase.end) + 0.25 + (i + rand(0, 0.7)) * 0.17;
    const vol = s.melody * rand(0.1, 0.2);
    defer(e, v, when, () => mallet(e, v, any([86, 88, 90, 93]), when, vol, { pan: rand(-0.7, 0.7), ring: 0.3, send: 0.6, plain: true }));
  }
}

/** Všechny zvuky aplikace; `t` je čas spuštění v kontextu (ctx.currentTime). */
export const SOUNDS = {
  /** Roztržení obalu: zoubky se rozjedou, svár praskne a fólie došustí. */
  tear(e: Engine, t: number) {
    const burst = e.samples?.pick("tear") ?? null;
    const rustle = e.samples?.pick("foil") ?? null;
    // Trhal-li hráč prstem, zoubky už slyšel: rovnou praskne zbytek.
    const following = t - e.rip.at < 0.35 && t >= e.rip.at;
    const v = voice(e, "foil", t, 1.1);
    const main = following ? t + 0.01 : t + 0.13;
    if (!following) {
      let at = 0;
      for (let gap = 0.024; at < 0.12; at += gap * rand(0.7, 1.25), gap *= 0.88) {
        pop(e, v, e.snaps, t + at, 0.1 + at * 0.9, { pan: -0.3 + at * 2, send: 0.06 });
      }
      slice(e, v, e.foil, t, 0.17, { gain: 0.16, shape: [[0.5, 0.5], [0.92, 1]], low: 700, top: 8000, pan: -0.25 });
    }
    if (burst) clip(e, v, burst, main, 0.6, { send: 0.1 });
    // prasknutí sváru: tělo ve středech, bez něj by trhání znělo jen jako šustot
    pop(e, v, e.snaps, main, burst ? 0.6 : 0.42, { rate: 0.55, send: 0.12 });
    slice(e, v, e.air, main, 0.13, { gain: burst ? 0.45 : 0.55, shape: [[0.05, 1], [0.35, 0.35]], low: 260, top: 1500, topTo: 500, send: 0.15 });
    slice(e, v, e.foil, main, 0.26, { gain: burst ? 0.3 : 1.7, rate: rand(0.95, 1.12), shape: [[0.02, 1], [0.25, 0.7], [0.6, 0.3]], low: 300, top: 11000, panTo: 0.25, send: 0.1 });
    // obal se ještě chvíli narovnává
    if (rustle) clip(e, v, rustle, main + 0.12, 0.28, { max: 0.6, pan: 0.2, send: 0.1 });
    else slice(e, v, e.foil, main + 0.1, rand(0.42, 0.55), { gain: 0.42, rate: rand(0.95, 1.1), shape: [[0.1, 1], [0.35, 0.35], [0.5, 0.6], [0.8, 0.15]], low: 700, top: 7000, pan: 0.2, send: 0.1 });
  },

  /**
   * Trhání prstem. Volá se po kouscích při tahu: šustění běží souvisle jednou texturou, jejíž
   * hlasitost sleduje rychlost prstu, a za každý překonaný zoubek praskne jeden lom.
   */
  rip(e: Engine, t: number, amount: number) {
    const r = e.rip;
    if (t - r.at > 0.25 || t < r.at) {
      r.from = rand(0, e.foil.duration - 0.5);
      r.origin = t;
    }
    const pos = (r.from + (t - r.origin)) % (e.foil.duration - 0.12);
    r.at = t;
    const { teeth, carry } = ripTeeth(r.carry, amount);
    r.carry = carry;
    const speed = Math.min(1, Math.max(0, amount) / 0.035);
    const v = voice(e, "rip", t, 0.12);
    slice(e, v, e.foil, t, 0.07, { gain: 0.05 + 0.06 * speed, offset: pos, shape: [[0.3, 1], [0.7, 1]], low: 500, top: 7500, send: 0.04 });
    if (!teeth) return;
    // nahraný lom nanejvýš každých 65 ms, mezi nimi zoubky ze syntézy
    const grain = t - r.grainAt > 0.065 || t < r.grainAt ? (e.samples?.pick("rip") ?? null) : null;
    if (grain) {
      r.grainAt = t;
      clip(e, v, grain, t, 0.085 + 0.06 * speed, { max: 0.14, pan: rand(-0.25, 0.25), send: 0.05 });
    }
    const n = Math.min(4, teeth);
    for (let i = 0; i < n; i++) pop(e, v, e.snaps, t + (i + rand(0, 0.8)) * 0.007, (0.13 + 0.03 * speed) * rand(0.5, 1), { pan: rand(-0.3, 0.3), send: 0.05 });
  },

  /** Karty vyjedou z balíčku: balík se sune po fólii, karty se protřepou a srovnají. */
  deal(e: Engine, t: number, count = 5) {
    const n = Math.max(1, Math.min(12, Math.round(count)));
    const step = Math.min(0.055, 0.42 / n);
    const v = voice(e, "card", t, n * step + 0.3);
    slice(e, v, e.paper, t, n * step + 0.16, { gain: 0.2, rate: 0.8, shape: [[0.3, 1], [0.7, 0.8]], low: 500, top: 3200, send: 0.06 });
    for (let i = 0; i < n; i++) {
      const at = t + 0.03 + i * step + rand(0, 0.35) * step;
      const pan = rand(-0.25, 0.25);
      slice(e, v, e.paper, at, rand(0.05, 0.08), { gain: rand(0.28, 0.42), rate: rand(0.9, 1.25), shape: [[0.15, 1], [0.5, 0.4]], low: 600, top: 5500, pan, send: 0.05 });
      pop(e, v, e.ticks, at + 0.004, rand(0.06, 0.11), { rate: 1 + i * 0.012, pan, send: 0.06 });
    }
    // srovnání balíku o stůl
    const end = t + 0.03 + n * step + 0.05;
    pop(e, v, e.ticks, end, 0.17, { rate: 0.7, top: 2600, send: 0.1 });
    pop(e, v, e.ticks, end + rand(0.05, 0.065), 0.12, { rate: 0.75, top: 2600, send: 0.1 });
  },

  /** Odhození karty: sklouzne po balíku, hrana se pustí a karta zatřepotá na stranu letu. */
  swipe(e: Engine, t: number, dir = -1) {
    const side = Math.sign(dir) || -1;
    const dur = rand(0.12, 0.17);
    const v = voice(e, "card", t, dur + 0.16);
    const mid = rand(0.3, 0.5);
    slice(e, v, e.paper, t, dur, {
      gain: rand(0.62, 0.75),
      rate: rand(0.85, 1.18),
      shape: [[0.1, rand(0.35, 0.6)], [mid, 1], [mid + 0.2, rand(0.5, 0.75)], [0.85, 0.2]],
      low: 420,
      top: 3000,
      topTo: 6000,
      pan: side * 0.1,
      panTo: side * 0.6,
      send: 0.06,
    });
    pop(e, v, e.ticks, t + dur * rand(0.55, 0.7), 0.17, { pan: side * 0.4, send: 0.06 });
    // třepotání karty ve vzduchu: pár měkkých tepů, každý slabší
    const flaps = 3 + Math.round(Math.random());
    const shape: [number, number][] = [];
    for (let i = 0; i < flaps; i++) shape.push([(i + 0.45) / flaps, 0.75 ** i], [(i + 0.95) / flaps, 0.12 * 0.75 ** i]);
    slice(e, v, e.air, t + dur * 0.6, rand(0.1, 0.13), { gain: 0.075, shape, low: 320, top: 1500, pan: side * 0.45, panTo: side * 0.8, send: 0.08 });
  },

  /**
   * Nabití vzácné karty: plocha na dominantě se otevírá a úhozy zrychlují k prvnímu tónu
   * odhalení. Všechno se počítá z `ms`, takže zvuk sedí na jakoukoli délku animace.
   * Začne-li odhalení dřív (klepnutím), nabití během pár desítek ms zmizí.
   */
  charge(e: Engine, t: number, tier: number, ms: number) {
    const dur = Math.max(0.2, Number.isFinite(ms) ? ms / 1000 : 0);
    const power = Math.max(1, Math.min(4, tier));
    const v = voice(e, "music", t, dur + 0.4, CHARGE_FADE);
    pad(e, v, chargeChord(power), t, dur, { vol: 0.066 + power * 0.007, attack: 0, release: 0.12, top: 500, topTo: 1300 + power * 350, swell: true, send: 0.35 });
    slice(e, v, e.air, t, dur + 0.05, { gain: 0.03 + power * 0.012, shape: [[0.4, 0.1], [0.75, 0.4], [0.95, 1]], low: 500, top: 900, topTo: 3500, send: 0.3 });
    for (const n of chargePulses(power, dur)) {
      const at = t + n.at * dur;
      mallet(e, v, n.midi, at, (0.045 + power * 0.005) * n.vel, { ring: 0.12, pan: rand(-0.15, 0.15), send: 0.25, plain: true });
      if (power >= 3 && n.at > 0.35) drum(e, v, 45, at, 0.012 * power * n.vel, 0.09);
    }
  },

  /** Otočení karty: hrana se zvedne, karta se převalí vzduchem a dosedne za `ms`. */
  flip(e: Engine, t: number, ms = 280) {
    const dur = Math.max(0.12, ms / 1000);
    const v = voice(e, "card", t, dur + 0.12);
    slice(e, v, e.paper, t, dur * 0.4, { gain: 0.5, rate: rand(0.95, 1.2), shape: [[0.2, 1], [0.6, 0.4]], low: 600, top: 6500, send: 0.05 });
    slice(e, v, e.air, t + dur * 0.15, dur * 0.8, { gain: 0.07, shape: [[0.35, 0.6], [0.7, 1], [0.95, 0.25]], low: 350, top: 900, topTo: 2200, send: 0.1 });
    slice(e, v, e.paper, t + dur * 0.55, dur * 0.42, { gain: 0.3, rate: rand(0.8, 1), shape: [[0.8, 1]], low: 500, top: 4000, send: 0.05 });
    pop(e, v, e.ticks, t + dur * 0.03, 0.1, { rate: 1.25, send: 0.05 });
    pop(e, v, e.ticks, t + dur * 0.96, 0.4, { rate: 0.85, top: 6000, send: 0.12 });
  },

  /** Odhalení karty podle úrovně rarity: čím vzácnější, tím delší kus motivu. */
  hit(e: Engine, t: number, tier: Tier) {
    perform(e, t, phraseFor(tier), STYLE[tier]);
  },

  /** God pack: celá fráze a odpověď, která dojde domů o tercii výš. */
  god(e: Engine, t: number) {
    perform(e, t, GOD_PHRASE, STYLE.god);
  },

  /** Balíček vzatý z regálu: prsty na fólii a tiché odlepení od ostatních. */
  pick(e: Engine, t: number) {
    const v = voice(e, "foil", t, 0.3);
    // dva výřezy přes sebe: jeden sám občas trefí tiché místo fólie
    for (const at of [0, 0.03]) slice(e, v, e.foil, t + at, rand(0.16, 0.2), { gain: 0.34, rate: rand(0.75, 0.95), shape: [[0.1, 1], [0.3, 0.4], [0.55, 0.6]], low: 400, top: 4500, send: 0.06 });
    slice(e, v, e.paper, t, 0.14, { gain: 0.16, rate: 0.8, low: 400, top: 3000, send: 0.06 });
    pop(e, v, e.ticks, t + 0.02, 0.16, { rate: 0.6, top: 2200, send: 0.08 });
  },

  /** Naskenovaná karta přidaná do alba: zasune se do kapsy a tiše potvrdí kvintou D–A. */
  added(e: Engine, t: number) {
    const v = voice(e, "card", t, 1.2);
    slice(e, v, e.paper, t, 0.15, { gain: 0.24, rate: rand(0.9, 1.1), shape: [[0.3, 0.6], [0.8, 1]], low: 500, top: 4500, send: 0.05 });
    pop(e, v, e.ticks, t + 0.15, 0.1, { rate: 0.8, top: 4000, send: 0.08 });
    mallet(e, v, 74, t + 0.15, 0.045, { pan: -0.1, ring: 0.25 });
    mallet(e, v, 81, t + 0.24, 0.036, { pan: 0.1, ring: 0.28 });
  },
};
