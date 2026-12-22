// Předem vykreslené šumové textury: praskání fólie, tření papíru, cvaknutí karty a odezva
// místnosti. Papír a fólie nezní jako filtrovaný šum, ale jako stovky drobných lomů, z nichž
// každý krátce rozezní kus materiálu – počítat to při každém zvuku by telefon zdržovalo.
// Počítají se jednou, po částech ve volných chvílích (prepareTextures), a zvuky z nich pak
// hrají náhodné výřezy s náhodnou rychlostí, takže dvě přehrání nejsou nikdy stejná.
//
// Data jsou obyčejná pole bez vazby na AudioContext (ten smí vzniknout až po klepnutí).
// Počítá se s 48 kHz; na zařízení se 44,1 kHz jsou textury jen o 9 % hlubší, což nevadí.

const RATE = 48000;

export interface Textures {
  /** Šustění fólie: shluky lomů různé velikosti. */
  foil: Float32Array;
  /** Tření karty o kartu: zrnitý šum papírových vláken. */
  paper: Float32Array;
  /** Měkký růžový šum (vzduch, úder paličky). */
  air: Float32Array;
  /** Jednotlivé lomy zoubků fólie při trhání. */
  snaps: Float32Array[];
  /** Cvaknutí tuhé karty (hrana karty dopadne nebo se pustí). */
  ticks: Float32Array[];
  /** Odezva místnosti, levý a pravý kanál. */
  room: [Float32Array, Float32Array];
}

type Rng = () => number;
const between = (r: Rng, min: number, max: number) => min + r() * (max - min);
/** Náhodná výška rovnoměrně v oktávách, ne v hertzech. */
const pitch = (r: Rng, min: number, max: number) => min * (max / min) ** r();

/** Přičte tlumený kmit; začíná v nule, takže necvakne. `tau` je doba dozvuku v sekundách. */
function ring(out: Float32Array, at: number, freq: number, tau: number, amp: number) {
  const w = (2 * Math.PI * freq) / RATE;
  const decay = Math.exp(-1 / (tau * RATE));
  const k = 2 * decay * Math.cos(w);
  const end = Math.min(out.length, at + Math.ceil(tau * RATE * 7));
  let y1 = 0;
  let y2 = -amp * Math.sin(w) / decay;
  for (let i = at; i < end; i++) {
    const y = k * y1 - decay * decay * y2;
    out[i] += y;
    y2 = y1;
    y1 = y;
  }
}

/** Vyrovná špičku na `peak` a zahladí začátek a konec (výřez pak může začít kdekoli). */
function finish(out: Float32Array, peak: number, fade = 24): Float32Array {
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  const g = max > 0 ? peak / max : 0;
  for (let i = 0; i < out.length; i++) out[i] *= g * Math.min(1, i / fade, (out.length - 1 - i) / fade);
  return out;
}

/** Jeden lom fólie: větší lom je hlubší a doznívá déle, malý je jen suché ťuknutí. */
function crack(out: Float32Array, at: number, size: number, r: Rng) {
  const f = pitch(r, 1700, 8000) * (1.3 - 0.55 * size);
  const tau = 0.0004 + size * between(r, 0.0008, 0.003);
  ring(out, at, f, tau, size);
  ring(out, at, f * between(r, 1.6, 2.4), tau * 0.6, size * 0.75);
  if (size > 0.12) ring(out, at, f * between(r, 0.32, 0.5), tau * 1.6, size * 0.4);
}

function foil(r: Rng): Float32Array {
  const out = new Float32Array(RATE * 2.4);
  let t = 0;
  let density = 300;
  let next = 0;
  while (t < out.length) {
    // materiál povoluje ve shlucích: hustota lomů se po pár desítkách ms mění
    if (t >= next) {
      density = pitch(r, 90, 1300);
      next = t + between(r, 0.02, 0.09) * RATE;
    }
    // velikosti jako u skutečného mačkání: spousta drobných, občas jeden velký
    crack(out, Math.floor(t), Math.min(1, 0.035 / (r() + 0.012) ** 0.75), r);
    t += (-Math.log(1 - r()) / density) * RATE;
  }
  return finish(out, 0.9);
}

function paper(r: Rng): Float32Array {
  const out = new Float32Array(RATE * 1.8);
  let low = 0;
  let mid = 0;
  let grain = 0;
  let wave = 0;
  for (let i = 0; i < out.length; i++) {
    const n = r() * 2 - 1;
    low += 0.06 * (n - low);
    mid += 0.42 * (n - mid);
    // vlákna: rychlé nerovnosti (stovky Hz) a pomalejší změna přítlaku
    grain += 0.045 * (Math.abs(r() * 2 - 1) - grain);
    wave += 0.0022 * (r() - wave);
    const rough = Math.max(0, (grain - 0.38) * 6) ** 3 * Math.max(0.15, 1 + (wave - 0.5) * 16);
    out[i] = (mid - low + n * 0.12) * (0.05 + rough);
  }
  // hrana karty přeskakuje přes vlákna: drobná suchá ťuknutí
  for (let i = 0; i < 1100; i++) crack(out, Math.floor(r() * (out.length - 1)), 0.05 + 0.3 * r() ** 4, r);
  return finish(out, 0.9);
}

/** Růžový šum (Paul Kellet): energie klesá s výškou, na rozdíl od bílého nesyčí. */
function air(r: Rng): Float32Array {
  const out = new Float32Array(RATE * 3);
  let a = 0;
  let b = 0;
  let c = 0;
  for (let i = 0; i < out.length; i++) {
    const n = r() * 2 - 1;
    a = 0.99765 * a + n * 0.099046;
    b = 0.963 * b + n * 0.2965164;
    c = 0.57 * c + n * 1.0526913;
    out[i] = a + b + c + n * 0.1848;
  }
  return finish(out, 0.9);
}

function snap(r: Rng): Float32Array {
  const out = new Float32Array(RATE * 0.05);
  crack(out, 30, between(r, 0.6, 1), r);
  // za hlavním lomem se fólie ještě chvilku trhá
  for (let i = 0, n = 4 + r() * 6; i < n; i++) crack(out, 60 + Math.floor(r() ** 1.6 * RATE * 0.028), between(r, 0.05, 0.35), r);
  return finish(out, 0.9);
}

function tick(r: Rng): Float32Array {
  const out = new Float32Array(RATE * 0.09);
  const body = between(r, 620, 980);
  // karta je lehká a tlumená: rezonance jen naznačí velikost, jinak by zněla jako dřívko
  ring(out, 24, body, 0.0035, 0.7);
  ring(out, 24, body * between(r, 1.5, 1.8), 0.003, 0.6);
  ring(out, 24, body * between(r, 2.6, 3.4), 0.002, 0.6);
  let soft = 0;
  for (let i = 24; i < 1200; i++) {
    soft += 0.35 * (r() * 2 - 1 - soft);
    out[i] += soft * Math.min(1, (i - 24) / 20) * Math.exp(-(i - 24) / 170) * 1.6;
  }
  // dotyk není v jednom bodě: hrana dosedne během pár milisekund
  for (let i = 0; i < 9; i++) crack(out, 24 + Math.floor(r() * 260), between(r, 0.06, 0.3), r);
  return finish(out, 0.9);
}

/** Menší místnost s měkkými stěnami: pár prvních odrazů a dozvuk, který postupně tmavne. */
function room(r: Rng): Float32Array {
  const len = Math.floor(RATE * 2.3);
  const out = new Float32Array(len);
  let y = 0;
  for (let i = 0; i < len; i++) {
    const p = i / len;
    y += (0.55 - 0.47 * Math.sqrt(p)) * (r() * 2 - 1 - y);
    // dozvuk nabíhá (rozptyl), ať se první milisekundy neslyší jako šum
    out[i] = y * Math.min(1, i / (RATE * 0.03)) * Math.exp(-5.2 * p) * (1 - p);
  }
  for (let i = 0; i < 9; i++) {
    const at = Math.floor(between(r, 0.007, 0.075) * RATE);
    const amp = 0.5 * (1 - at / (RATE * 0.1)) * (r() < 0.5 ? -1 : 1);
    for (let k = 0; k < 40; k++) out[at + k] += amp * Math.sin((Math.PI * k) / 40) * 0.25;
  }
  return out;
}

let done: Partial<Textures> = {};
const r: Rng = Math.random;
const STEPS: (() => void)[] = [
  () => (done.foil = foil(r)),
  () => (done.paper = paper(r)),
  () => (done.snaps = Array.from({ length: 12 }, () => snap(r))),
  () => (done.ticks = Array.from({ length: 8 }, () => tick(r))),
  () => (done.air = air(r)),
  () => (done.room = [room(r), room(r)]),
];
let step = 0;

/** Textury hned: dopočítá, co ještě chybí (obvykle nic, viz prepareTextures). */
export function textures(): Textures {
  while (step < STEPS.length) STEPS[step++]();
  return done as Textures;
}

/** Spočítá textury po jedné ve volných chvílích, ať první roztržení balíčku nic nezdrží. */
export function prepareTextures() {
  if (step >= STEPS.length) return;
  const idle: (fn: () => void) => void =
    typeof requestIdleCallback === "function" ? (fn) => requestIdleCallback(fn, { timeout: 4000 }) : (fn) => setTimeout(fn, 200);
  idle(() => {
    if (step < STEPS.length) STEPS[step++]();
    prepareTextures();
  });
}
