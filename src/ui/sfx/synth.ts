// Nástroje: výřezy textur (papír, fólie), nahrávky, palička, plocha, buben a třpyt.
import { type Engine, track, type Voice } from "./engine";
import type { Clip } from "./samples";

export const rand = (min: number, max: number) => min + Math.random() * (max - min);
export const any = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export interface Place {
  /** Poloha ve stereu −1 až 1; s `panTo` se během zvuku přesouvá. */
  pan?: number;
  panTo?: number;
  /** Kolik jde do dozvuku. */
  send?: number;
}

function place(e: Engine, v: Voice, node: AudioNode, t: number, dur: number, o: Place) {
  const p = e.ctx.createStereoPanner();
  p.pan.setValueAtTime(o.pan ?? 0, t);
  if (o.panTo !== undefined) p.pan.linearRampToValueAtTime(o.panTo, t + dur);
  node.connect(p);
  p.connect(v.out);
  if (o.send) {
    const s = e.ctx.createGain();
    s.gain.value = o.send;
    p.connect(s).connect(v.send);
  }
}

function filter(e: Engine, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = e.ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

/**
 * Hlasitost, která začíná v nule. Nulu má i před časem `t`: výchozí hodnota je 1 a zdroj může
 * kvůli zaokrouhlení začít o vzorek dřív než obálka – ten jeden vzorek naplno pak lupne.
 */
function silent(e: Engine, t: number): GainNode {
  const g = e.ctx.createGain();
  g.gain.value = 0;
  g.gain.setValueAtTime(0, t);
  return g;
}

/** Úder: lineární náběh (neklikne) a přirozené exponenciální doznění s časem `tau`. */
function struck(e: Engine, t: number, peak: number, attack: number, tau: number): GainNode {
  const g = silent(e, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setTargetAtTime(0, t + attack, tau);
  return g;
}

/** Za kolik násobků `tau` je doznění pod −65 dB a zdroj se smí zastavit. */
const SILENT = 7.5;

// --- Papír a fólie ------------------------------------------------------------------

export interface Slice extends Place {
  gain: number;
  /** Rychlost přehrání (výška materiálu). */
  rate?: number;
  /** Začátek výřezu v sekundách; výchozí je náhodné místo textury. */
  offset?: number;
  /** Obálka: dvojice [podíl délky 0–1, hlasitost 0–1]; začátek a konec jsou v nule. */
  shape?: [number, number][];
  /** Pásmo: dolní a horní mez, `topTo` = kam se horní mez posune. */
  low?: number;
  top?: number;
  topTo?: number;
}

/** Zahraje výřez textury s obálkou a pásmem. */
export function slice(e: Engine, v: Voice, buffer: AudioBuffer, t: number, dur: number, o: Slice) {
  const rate = o.rate ?? 1;
  const src = e.ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const spare = buffer.duration - dur * rate - 0.02;
  src.start(t, o.offset ?? rand(0, Math.max(0, spare)), (dur + 0.01) * rate);
  track(e, v, src, t + dur + 0.01);
  const g = silent(e, t);
  for (const [p, level] of o.shape ?? [[0.05, 1], [0.7, 0.6]]) g.gain.linearRampToValueAtTime(level * o.gain, t + p * dur);
  g.gain.linearRampToValueAtTime(0, t + dur);
  let node: AudioNode = src;
  if (o.low) node = node.connect(filter(e, "highpass", o.low));
  if (o.top) {
    const f = filter(e, "lowpass", o.top, 0.5);
    if (o.topTo) {
      f.frequency.setValueAtTime(o.top, t);
      f.frequency.exponentialRampToValueAtTime(o.topTo, t + dur);
    }
    node = node.connect(f);
  }
  node.connect(g);
  place(e, v, g, t, dur, o);
}

/** Krátký hotový zvuk (lom fólie, cvaknutí karty) v náhodné variantě. */
export function pop(e: Engine, v: Voice, list: AudioBuffer[], t: number, gain: number, o: Place & { rate?: number; top?: number } = {}) {
  const src = e.ctx.createBufferSource();
  src.buffer = any(list);
  const rate = (o.rate ?? 1) * rand(0.88, 1.14);
  src.playbackRate.value = rate;
  const dur = src.buffer.duration / rate;
  src.start(t);
  track(e, v, src, t + dur);
  const g = e.ctx.createGain();
  g.gain.value = gain * rand(0.75, 1.15);
  (o.top ? src.connect(filter(e, "lowpass", o.top)) : src).connect(g);
  place(e, v, g, t, dur, o);
}

/** Nahrávka: pokaždé trochu jiná výška a hlasitost; `max` omezí délku. */
export function clip(e: Engine, v: Voice, c: Clip, t: number, gain: number, o: Place & { rate?: number; max?: number } = {}) {
  const rate = (o.rate ?? 1) * rand(0.94, 1.07);
  const left = c.buffer.duration - c.offset;
  const dur = Math.min(left / rate, o.max ?? 10);
  const src = e.ctx.createBufferSource();
  src.buffer = c.buffer;
  src.playbackRate.value = rate;
  src.start(t, c.offset, (dur + 0.01) * rate);
  track(e, v, src, t + dur + 0.01);
  const g = silent(e, t);
  const level = c.gain * gain * rand(0.88, 1.12);
  g.gain.linearRampToValueAtTime(level, t + 0.002);
  g.gain.setValueAtTime(level, t + Math.max(0.002, dur - 0.03));
  g.gain.linearRampToValueAtTime(0, t + dur);
  src.connect(g);
  place(e, v, g, t, dur, o);
}

// --- Tóny ---------------------------------------------------------------------------

function tone(e: Engine, v: Voice, wave: PeriodicWave | null, freq: number, t: number, dur: number, cents = 0): OscillatorNode {
  const o = e.ctx.createOscillator();
  if (wave) o.setPeriodicWave(wave);
  o.frequency.value = freq;
  o.detune.value = cents;
  o.start(t);
  o.stop(t + dur);
  track(e, v, o, t + dur);
  return o;
}

/**
 * Měkká palička na dřevěném nebo kovovém plátku (mezi kalimbou a celestou): hlas s tichým, nepatrně
 * rozladěným stínem, krátký horní alikvot a tichý dotek paličky. `plain` je jen samotný hlas
 * pro tóny v pozadí: zní skoro stejně a telefon kvůli němu nevytváří desítky uzlů navíc.
 */
export function mallet(e: Engine, v: Voice, midi: number, t: number, vol: number, o: Place & { ring?: number; plain?: boolean } = {}) {
  const f = hz(midi);
  // vyšší tóny doznívají dřív, jako u skutečného nástroje
  const tau = (o.ring ?? 0.42) * Math.min(1.25, (440 / f) ** 0.35);
  const body = tone(e, v, e.waves.mallet, f, t, tau * SILENT).connect(struck(e, t, vol * 0.75, 0.004, tau));
  if (o.plain) return place(e, v, body, t, tau, { send: 0.3, ...o });
  const mix = e.ctx.createGain();
  body.connect(mix);
  // druhý hlas je tišší: stejně silné by se v mono reproduktoru telefonu občas vyrušily
  tone(e, v, e.waves.mallet, f, t, tau * SILENT, 6).connect(struck(e, t, vol * 0.25, 0.006, tau * 0.8)).connect(mix);
  tone(e, v, null, f * 3.98, t, 0.06 * SILENT).connect(struck(e, t, vol * Math.min(0.16, 140 / f), 0.002, 0.045)).connect(mix);
  place(e, v, mix, t, tau, { send: 0.3, ...o });
  slice(e, v, e.air, t, 0.03, { gain: vol * 0.5, shape: [[0.12, 1], [0.4, 0.3]], low: 250, top: 1800, pan: o.pan });
}

/** Teplá plocha: ke každému tónu tišší rozladěný protějšek na druhé straně, filtr drží výšky zpátky. */
export function pad(
  e: Engine,
  v: Voice,
  notes: number[],
  t: number,
  dur: number,
  o: { vol: number; attack: number; release: number; top?: number; topTo?: number; swell?: boolean; send?: number },
) {
  const end = t + dur + o.release;
  const lp = filter(e, "lowpass", o.top ?? 1500, 0.5);
  if (o.topTo) {
    lp.frequency.setValueAtTime(o.top ?? 1500, t);
    lp.frequency.exponentialRampToValueAtTime(o.topTo, t + dur);
  }
  const g = silent(e, t);
  const peak = o.vol / Math.sqrt(notes.length);
  if (o.swell) {
    // napětí: roste až do konce, nejvíc v poslední třetině
    g.gain.linearRampToValueAtTime(peak * 0.12, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(peak, t + dur);
    g.gain.linearRampToValueAtTime(0, end);
  } else {
    g.gain.linearRampToValueAtTime(peak, t + o.attack);
    g.gain.setValueAtTime(peak, t + Math.max(o.attack, dur));
    g.gain.setTargetAtTime(0, t + Math.max(o.attack, dur), o.release / 5);
  }
  const side = (pan: number, level: number) => {
    const p = e.ctx.createStereoPanner();
    p.pan.value = pan;
    const s = e.ctx.createGain();
    s.gain.value = level;
    s.connect(p).connect(lp);
    return s;
  };
  const near = e.ctx.createGain();
  near.gain.value = 0.9;
  near.connect(lp);
  const far = [side(0.8, 0.4), side(-0.8, 0.4)];
  notes.forEach((m, i) => {
    const o = (cents: number) => tone(e, v, e.waves.pad, hz(m), t, end - t + 0.3, cents);
    o(rand(-1, 1)).connect(near);
    o((i % 2 ? 7 : -7) + rand(-1, 1)).connect(far[i % 2]);
  });
  lp.connect(g);
  place(e, v, g, t, dur, { send: o.send ?? 0.4 });
}

/** Měkký tympán: alikvoty nese i malý reproduktor, který základní tón nezahraje. */
export function drum(e: Engine, v: Voice, midi: number, t: number, vol: number, tau = 0.28) {
  const o = tone(e, v, e.waves.drum, hz(midi), t, tau * SILENT);
  o.frequency.setValueAtTime(hz(midi) * 1.05, t);
  o.frequency.exponentialRampToValueAtTime(hz(midi), t + 0.07);
  const lp = filter(e, "lowpass", 1200, 0.5);
  lp.frequency.setValueAtTime(1200, t);
  lp.frequency.exponentialRampToValueAtTime(260, t + tau * 1.5);
  const g = struck(e, t, vol, 0.004, tau);
  o.connect(lp).connect(g);
  place(e, v, g, t, tau, { send: 0.25 });
  slice(e, v, e.air, t, 0.16, { gain: vol * 0.9, shape: [[0.03, 1], [0.25, 0.35]], low: 180, top: 1400, topTo: 350, send: 0.3 });
}

/** Závan vzduchu ve vyšším pásmu; nahrazuje činel, ale nesyčí. */
export function shimmer(e: Engine, v: Voice, t: number, dur: number, vol: number, shape: [number, number][] = [[0.06, 1], [0.35, 0.35]]) {
  for (const pan of [-0.5, 0.5]) slice(e, v, e.air, t, dur, { gain: vol, shape, low: 2200, top: 5200, pan, send: 0.5 });
}
