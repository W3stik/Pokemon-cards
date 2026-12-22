// Zvukový řetězec jednoho kontextu a správa znějících zvuků.
import type { SampleBank } from "./samples";
import { textures } from "./textures";
import { FADE, type Span, toStop, type VoiceGroup } from "./voices";

export interface Engine {
  ctx: BaseAudioContext;
  master: GainNode;
  /** Suchý vstup a vstup do dozvuku; zvuky se připojují přes `voice`, ne přímo. */
  dry: GainNode;
  wet: GainNode;
  foil: AudioBuffer;
  paper: AudioBuffer;
  air: AudioBuffer;
  snaps: AudioBuffer[];
  ticks: AudioBuffer[];
  /** Barvy tónů: palička (kalimba/celesta), smyčcová plocha a buben s alikvoty. */
  waves: { mallet: PeriodicWave; pad: PeriodicWave; drum: PeriodicWave };
  voices: Voice[];
  /**
   * Dlouhé fráze si další akordy připraví až chvíli předem: stovky uzlů najednou by zdržely
   * právě ten snímek, kdy se karta odhalí. Bez živého přehrávání (vykreslení do souboru)
   * se spustí hned.
   */
  later: (at: number, fn: () => void) => void;
  /** Nahrávky (volitelné); null = jen syntéza. */
  samples: SampleBank | null;
  /** Stav trhání prstem: zbytek nedoklapnutého zoubku, čas posledního kousku a místo v textuře. */
  rip: { carry: number; at: number; from: number; origin: number; grainAt: number };
}

/** Jeden znějící zvuk: všechny jeho vrstvy jdou přes `out`/`send`, takže jde ztlumit najednou. */
export interface Voice extends Span {
  out: GainNode;
  send: GainNode;
  sources: Map<AudioScheduledSourceNode, number>;
  /** Za jak dlouho (s) se ztlumí, když ho vytlačí jiný zvuk. */
  fade: number;
  /** Kolik částí ještě čeká na `later`; do té doby se zvuk nesmí odpojit. */
  pending: number;
}

/** Strop výstupu: do 0,4 beze změny, pak se špičky měkce ohnou a −4 dB nikdy nepřekročí. */
function ceiling(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    const a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < 0.4 ? a : 0.4 + 0.22 * Math.tanh((a - 0.4) / 0.22));
  }
  return curve;
}

/** Tón ze zadaných alikvotů (sinové, začíná v nule). */
function wave(ctx: BaseAudioContext, partials: number[]): PeriodicWave {
  const imag = new Float32Array(partials.length + 1);
  partials.forEach((a, i) => (imag[i + 1] = a));
  return ctx.createPeriodicWave(new Float32Array(imag.length), imag);
}

/**
 * Sestaví řetězec: zvuky → (suchý | dozvuk) → kompresor → strop → hlasitost → výstup.
 * Funguje i nad OfflineAudioContext (vykreslení zvuků do souboru při ladění).
 */
export function buildEngine(ctx: BaseAudioContext, volume: number, samples: SampleBank | null = null): Engine {
  const tex = textures();
  const toBuffer = (...channels: Float32Array[]) => {
    const b = ctx.createBuffer(channels.length, channels[0].length, ctx.sampleRate);
    channels.forEach((c, i) => b.getChannelData(i).set(c));
    return b;
  };

  const master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  const limit = ctx.createWaveShaper();
  limit.curve = ceiling();
  limit.connect(master);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 12;
  comp.ratio.value = 4;
  comp.attack.value = 0.004;
  comp.release.value = 0.25;
  comp.connect(limit);

  const dry = ctx.createGain();
  dry.connect(comp);
  const wet = ctx.createGain();
  const reverb = ctx.createConvolver();
  reverb.buffer = toBuffer(...tex.room);
  // dozvuk bez basů (duněl by) a bez ostrých výšek
  const lowCut = ctx.createBiquadFilter();
  lowCut.type = "highpass";
  lowCut.frequency.value = 220;
  const highCut = ctx.createBiquadFilter();
  highCut.type = "lowpass";
  highCut.frequency.value = 6000;
  wet.connect(reverb).connect(lowCut).connect(highCut).connect(comp);

  return {
    ctx,
    master,
    dry,
    wet,
    foil: toBuffer(tex.foil),
    paper: toBuffer(tex.paper),
    air: toBuffer(tex.air),
    snaps: tex.snaps.map((s) => toBuffer(s)),
    ticks: tex.ticks.map((s) => toBuffer(s)),
    waves: {
      mallet: wave(ctx, [1, 0.2, 0.09, 0.05, 0.015]),
      pad: wave(ctx, [1, 0.42, 0.26, 0.14, 0.09, 0.055, 0.035, 0.02]),
      drum: wave(ctx, [1, 0.75, 0.5, 0.34, 0.16, 0.09]),
    },
    voices: [],
    later: (_at, fn) => fn(),
    samples,
    rip: { carry: 0.9, at: -1, from: 0, origin: 0, grainAt: -1 },
  };
}

function drop(e: Engine, v: Voice) {
  v.out.disconnect();
  v.send.disconnect();
  const i = e.voices.indexOf(v);
  if (i >= 0) e.voices.splice(i, 1);
}

/** Ztlumí zvuk za `fade` sekund a jeho zdroje zastaví. */
export function stopVoice(v: Voice, t: number, fade = v.fade) {
  if (v.stopped) return;
  v.stopped = true;
  for (const g of [v.out.gain, v.send.gain]) {
    g.setValueAtTime(1, t);
    g.linearRampToValueAtTime(0, t + fade);
  }
  v.end = Math.min(v.end, t + fade);
  for (const [src, end] of v.sources) if (end > t + fade) src.stop(t + fade + 0.01);
}

/** Nový zvuk skupiny `group` od času `t`; když jich zní moc, nejstarší ustoupí. */
export function voice(e: Engine, group: VoiceGroup, t: number, dur: number, fade = FADE[group]): Voice {
  for (const old of toStop(e.voices, group, t)) stopVoice(old, t);
  // pojistka: kdyby prohlížeč neohlásil konec zdroje, starý zvuk se odpojí tady
  for (const old of e.voices.filter((v) => v.end < e.ctx.currentTime - 1)) drop(e, old);
  const v: Voice = { group, start: t, end: t + dur, out: e.ctx.createGain(), send: e.ctx.createGain(), sources: new Map(), fade, pending: 0 };
  v.out.connect(e.dry);
  v.send.connect(e.wet);
  e.voices.push(v);
  return v;
}

/** Zapíše zdroj ke zvuku; po doznění posledního se celý zvuk odpojí. */
export function track(e: Engine, v: Voice, src: AudioScheduledSourceNode, end: number) {
  v.sources.set(src, end);
  src.onended = () => {
    src.disconnect();
    v.sources.delete(src);
    if (!v.sources.size && !v.pending) drop(e, v);
  };
}

/** Část zvuku, která začne až v čase `at`; když ho mezitím něco vytlačí, už se nezahraje. */
export function defer(e: Engine, v: Voice, at: number, part: () => void) {
  v.pending++;
  e.later(at, () => {
    v.pending--;
    if (!v.stopped) part();
    else if (!v.sources.size) drop(e, v);
  });
}

/** `later` pro živé přehrávání: část připraví `LEAD` sekund předem. */
const LEAD = 0.25;
export function liveLater(ctx: BaseAudioContext): Engine["later"] {
  return (at, fn) => {
    const wait = at - ctx.currentTime - LEAD;
    if (wait > 0) setTimeout(fn, wait * 1000);
    else fn();
  };
}
