// Volitelné nahrávky: krátké soubory v public/sfx, které doplní nebo nahradí syntézu.
//
// JAK PŘIDAT NAHRÁVKU
//  1. Krátký soubor (WAV, MP3 nebo M4A; Ogg v Safari nehraje) dej do public/sfx/. Zdroj
//     a licenci zapiš do public/sfx/CREDITS.md.
//  2. Připiš ho níž do SAMPLES k události, ke které patří. Víc souborů = náhodné varianty,
//     nikdy dvakrát za sebou stejná. Ticho na začátku a hlasitost se srovnají samy, `gain`
//     jen doladí (1 = beze změny).
//  3. Když obsah souboru změníš, změň i jeho název: service worker bere soubory z mezipaměti
//     a pod stejným názvem by dál hrál ten starý.
//
// Prázdný seznam = čistá syntéza a žádný požadavek na síť. Syntéza zazní i tehdy, když
// nahrávka chybí, ještě se stahuje, nejde dekódovat nebo je zařízení offline.

/** tear = prasknutí obalu, foil = šustění po něm, rip = lomy pod prstem, ostatní jsou karty. */
export type SampleKind = "tear" | "foil" | "rip" | "swipe" | "deal" | "flip";

export interface Sample {
  file: string;
  gain?: number;
}

export type SampleConfig = Record<SampleKind, readonly Sample[]>;

export const SAMPLES: SampleConfig = {
  tear: [{ file: "tear-1.wav" }],
  foil: [{ file: "foil-1.wav" }, { file: "foil-2.wav" }, { file: "foil-3.wav" }],
  rip: Array.from({ length: 8 }, (_, i) => ({ file: `rip-${i + 1}.wav` })),
  swipe: [],
  deal: [],
  flip: [],
};

/** Dekódovaná nahrávka připravená k přehrání. */
export interface Clip {
  buffer: AudioBuffer;
  /** Kde v ní začíná zvuk (MP3 mívá na začátku desítky ms ticha). */
  offset: number;
  gain: number;
}

/** Náhodná varianta jiná než minule (`last`); −1, když žádná není. */
export function pickVariant(count: number, last: number, random: () => number = Math.random): number {
  if (count <= 0) return -1;
  if (count === 1) return 0;
  if (last < 0 || last >= count) return Math.min(count - 1, Math.floor(random() * count));
  const i = Math.min(count - 2, Math.floor(random() * (count - 1)));
  return i < last ? i : i + 1;
}

/** Index prvního slyšitelného vzorku (−40 dB pod špičkou), o 2 ms dřív kvůli náběhu. */
export function soundStart(data: Float32Array, rate: number): number {
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  if (peak === 0) return 0;
  const i = data.findIndex((v) => Math.abs(v) > peak * 0.01);
  return Math.max(0, i - Math.round(rate * 0.002));
}

/** Efektivní hlasitost nejhlasitějších 50 ms, na kterou se nahrávky srovnávají. */
export const REF_RMS = 0.12;
export function levelGain(data: Float32Array, rate: number): number {
  const win = Math.max(1, Math.min(data.length, Math.round(rate * 0.05)));
  let sum = 0;
  let max = 0;
  for (let i = 0; i < data.length; i++) {
    sum += data[i] ** 2;
    if (i >= win) sum -= data[i - win] ** 2;
    max = Math.max(max, sum);
  }
  const rms = Math.sqrt(max / win);
  return rms > 1e-4 ? Math.min(8, REF_RMS / rms) : 0;
}

export interface SampleBank {
  /** Stáhne a dekóduje nahrávky; volá se po prvním klepnutí, opakované volání nic nestojí. */
  load(ctx: BaseAudioContext): Promise<void>;
  /** Náhodná varianta, nebo null = zahraj syntézu. */
  pick(kind: SampleKind): Clip | null;
}

/** Po neúspěchu (offline) se to zkusí znovu nejdřív za minutu. */
const RETRY_MS = 60_000;

export function createSampleBank(
  config: SampleConfig,
  io: { fetch?: (url: string) => Promise<Response>; url?: (file: string) => string; now?: () => number } = {},
): SampleBank {
  const get = io.fetch ?? ((url) => fetch(url));
  const toUrl = io.url ?? ((file) => new URL(`sfx/${file}`, document.baseURI).href);
  const now = io.now ?? (() => Date.now());
  const clips = new Map<Sample, Clip>();
  const last: Partial<Record<SampleKind, Sample>> = {};
  const wanted = [...new Set(Object.values(config).flat())];
  let running: Promise<void> | null = null;
  let retryAt = 0;

  async function loadOne(ctx: BaseAudioContext, sample: Sample) {
    const res = await get(toUrl(sample.file));
    if (!res.ok) throw new Error(`${sample.file}: ${res.status}`);
    const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
    const data = buffer.getChannelData(0);
    const gain = levelGain(data, buffer.sampleRate) * (sample.gain ?? 1);
    if (gain > 0) clips.set(sample, { buffer, offset: soundStart(data, buffer.sampleRate) / buffer.sampleRate, gain });
  }

  return {
    load(ctx) {
      if (running) return running;
      const missing = wanted.filter((s) => !clips.has(s));
      if (!missing.length || now() < retryAt) return Promise.resolve();
      retryAt = now() + RETRY_MS;
      // chybějící nahrávka není chyba aplikace: místo ní hraje syntéza
      running = Promise.allSettled(missing.map((s) => loadOne(ctx, s))).then(() => {
        running = null;
      });
      return running;
    },
    pick(kind) {
      const ready = config[kind].filter((s) => clips.has(s));
      const before = last[kind];
      const i = pickVariant(ready.length, before ? ready.indexOf(before) : -1);
      if (i < 0) return null;
      last[kind] = ready[i];
      return clips.get(ready[i]) ?? null;
    },
  };
}
