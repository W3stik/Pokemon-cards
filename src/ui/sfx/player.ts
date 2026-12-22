// Přehrávač hotových zvuků. Všechny jsou předem smíchané ze skutečných nahrávek ve dvou
// souborech (public/sfx, dělá je scripts/build-sfx.mjs); tady se z nich jen pouští výřezy.
import { MARK, SPRITES } from "./sprite";
import { FADE, type Span, toStop, type VoiceGroup } from "./voices";

interface Clip {
  buffer: AudioBuffer;
  offset: number;
  seconds: number;
}

interface Voice extends Span {
  gain: GainNode;
  source: AudioBufferSourceNode;
  /** Za jak dlouho (s) se ztlumí, když ho vytlačí jiný zvuk. */
  fade: number;
}

export interface PlayOptions {
  gain?: number;
  /** −1 vlevo, 1 vpravo. */
  pan?: number;
  rate?: number;
  /** Hraje jen posledních `tail` sekund zvuku. */
  tail?: number;
  fade?: number;
}

export interface Player {
  ctx: BaseAudioContext;
  master: GainNode;
  /** Pustí zvuk; když ještě není stažený, neudělá nic. */
  play(name: string, group: VoiceGroup, options?: PlayOptions): void;
  stopAll(): void;
}

/**
 * O kolik dekodér zvuk posunul: AAC má na začátku ticho a každý prohlížeč ho ořízne jinak.
 * Pozná se podle značky na začátku souboru.
 */
export function codecDelay(data: Float32Array, rate: number): number {
  const end = Math.min(data.length, Math.round(rate * (MARK + 0.15)));
  for (let i = 0; i < end; i++) if (Math.abs(data[i]) > 0.3) return i / rate - MARK;
  return 0;
}

/** Náhodná varianta jiná než minule. */
export function pickVariant(count: number, last: number, random: () => number = Math.random): number {
  if (count <= 1) return 0;
  if (last < 0 || last >= count) return Math.min(count - 1, Math.floor(random() * count));
  const i = Math.min(count - 2, Math.floor(random() * (count - 1)));
  return i < last ? i : i + 1;
}

/** Po neúspěchu (offline) se stahování zkusí znovu nejdřív za minutu. */
const RETRY_MS = 60_000;

export interface Library {
  /** Stáhne a dekóduje, co chybí; opakované volání nic nestojí. */
  load(ctx: BaseAudioContext): Promise<void>;
  get(name: string): Clip | null;
}

export function createLibrary(
  io: { fetch?: (url: string) => Promise<Response>; url?: (file: string) => string; now?: () => number } = {},
): Library {
  const get = io.fetch ?? ((url) => fetch(url));
  const toUrl = io.url ?? ((file) => new URL(`sfx/${file}`, document.baseURI).href);
  const now = io.now ?? (() => Date.now());
  const clips = new Map<string, Clip>();
  const files = SPRITES.map((sprite) => ({ sprite, ready: null as Promise<void> | null, retryAt: 0 }));
  type File = (typeof files)[number];

  async function loadFile(f: File, ctx: BaseAudioContext) {
    const res = await get(toUrl(f.sprite.file));
    if (!res.ok) throw new Error(`${f.sprite.file}: ${res.status}`);
    const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
    const delay = codecDelay(buffer.getChannelData(0), buffer.sampleRate);
    for (const [name, [start, seconds]] of Object.entries(f.sprite.at)) {
      clips.set(name, { buffer, offset: Math.max(0, start + delay), seconds });
    }
  }

  const ready = (f: File, ctx: BaseAudioContext): Promise<void> => {
    if (!f.ready && now() >= f.retryAt) {
      f.ready = loadFile(f, ctx).catch(() => {
        // chybějící zvuk není chyba aplikace, jen je ticho
        f.ready = null;
        f.retryAt = now() + RETRY_MS;
      });
    }
    return f.ready ?? Promise.resolve();
  };

  return {
    load: (ctx) => Promise.all(files.map((f) => ready(f, ctx))).then(() => undefined),
    get: (name) => clips.get(name) ?? null,
  };
}

/** Strop výstupu: do 0,75 beze změny, souběh hlasitých zvuků se měkce ohne pod 1. */
function ceiling(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    const a = Math.abs(x) * 2;
    curve[i] = Math.sign(x) * (a < 0.75 ? a : 0.75 + 0.23 * Math.tanh((a - 0.75) / 0.23));
  }
  return curve;
}

export function createPlayer(ctx: BaseAudioContext, volume: number, library: Library): Player {
  const master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  const limit = ctx.createWaveShaper();
  limit.curve = ceiling();
  limit.connect(master);
  // křivka stropu počítá se vstupem do ±2
  const input = ctx.createGain();
  input.gain.value = 0.5;
  input.connect(limit);
  const voices: Voice[] = [];

  const stop = (v: Voice, t: number) => {
    if (v.stopped) return;
    v.stopped = true;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setTargetAtTime(0, t, v.fade / 4);
    v.source.stop(t + v.fade + 0.01);
  };

  return {
    ctx,
    master,
    play(name, group, { gain = 1, pan = 0, rate = 1, tail, fade = FADE[group] } = {}) {
      const clip = library.get(name);
      if (!clip) return;
      const t = ctx.currentTime + 0.005;
      const length = tail === undefined ? clip.seconds : Math.min(tail, clip.seconds);
      // zkrácený zvuk začíná uprostřed nahrávky: bez náběhu by luplo
      const attack = length < clip.seconds ? Math.min(0.08, length / 3) : 0;
      const start = t + (tail === undefined ? 0 : Math.max(0, tail - length));
      const end = start + length / rate;
      for (const old of toStop(voices, group, t)) stop(old, t);

      const source = ctx.createBufferSource();
      source.buffer = clip.buffer;
      source.playbackRate.value = rate;
      const g = ctx.createGain();
      g.gain.setValueAtTime(attack ? 0 : gain, start);
      if (attack) g.gain.linearRampToValueAtTime(gain, start + attack);
      const place = ctx.createStereoPanner();
      place.pan.value = pan;
      source.connect(g).connect(place).connect(input);
      const v: Voice = { group, start, end, gain: g, source, fade };
      voices.push(v);
      source.onended = () => {
        place.disconnect();
        voices.splice(voices.indexOf(v), 1);
      };
      source.start(start, clip.offset + clip.seconds - length, length);
    },
    stopAll() {
      for (const v of [...voices]) stop(v, ctx.currentTime);
    },
  };
}
