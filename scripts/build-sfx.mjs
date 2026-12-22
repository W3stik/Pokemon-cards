// Smíchá zvuky hry ze skutečných nahrávek do dvou souborů v public/sfx (AAC) a zapíše, kde
// v nich který zvuk leží (src/ui/sfx/sprite.ts). Nic se nesyntetizuje: tóny jsou z VSCO 2 CE,
// karty z Kenney Casino Audio, fólie z BigSoundBank (vše CC0, seznam v public/sfx/CREDITS.md).
//
//   node scripts/build-sfx.mjs <složka s nahrávkami> [složka pro WAV k poslechu]
//
// Složka obsahuje nahrávky pod názvy z NOTES, FOIL (.wav) a CARDS (.ogg). Míchá se v Chromiu přes OfflineAudioContext
// (Playwright), kóduje přes WebCodecs. Náhoda má pevné semínko, výsledek je vždy stejný.
// Po změně zvuků zvyš VERSION: service worker drží soubory v mezipaměti podle názvu.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const VERSION = 1;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const [from, wavDir] = process.argv.slice(2);
if (!from) throw new Error("Chybí složka s nahrávkami.");

/** Tónové nahrávky: skutečná výška (MIDI, změřená) a začátek tónu ve vteřinách. */
const NOTES = {
  cello_A2: [57, 0.055], cello_D2: [50.02, 0.149], cello_D4: [74.01, 0.175],
  harp_D2: [37.94, 0], harp_A2: [44.96, 0], harp_D4: [61.87, 0], harp_A4: [68.91, 0],
  harp_E5: [75.89, 0], harp_B5: [82.92, 0], harp_D6: [85.93, 0], harp_A6: [92.82, 0],
  piano_014: [48.98, 0], piano_016: [52.99, 0], piano_018: [57.02, 0], piano_020: [61.01, 0], piano_022: [65.02, 0],
  piano_024: [69.02, 0], piano_026: [73.05, 0], piano_028: [77.07, 0], piano_030: [81.19, 0],
  violin_Fs3: [65.99, 0.392], violin_A3: [68.99, 0.397], violin_E4: [75.99, 0.366], violin_D5: [85.99, 0.234],
};
/** Sáček z fólie (obal). */
const FOIL = ["1431", "1433", "1434"];
/** Skutečné hrací karty. */
const CARDS = [
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => `cardSlide${i}`),
  ...[1, 2, 3, 4].map((i) => `cardPlace${i}`),
  "cardShove2", "cardFan1", "cardTakeOutPackage2",
];

const files = {};
for (const id of [...Object.keys(NOTES), ...FOIL]) files[id] = (await readFile(join(from, `${id}.wav`))).toString("base64");
for (const id of CARDS) files[id] = (await readFile(join(from, `${id}.ogg`))).toString("base64");

/** Běží ve stránce: připraví window.render(název) a window.encode(kanály). */
async function studio({ files, NOTES }) {
  const RATE = 44100;
  const loader = new OfflineAudioContext(2, 1, RATE);
  const buf = {};
  for (const [id, data] of Object.entries(files)) buf[id] = await loader.decodeAudioData(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);

  let seed = 1;
  const rnd = (a = 0, b = 1) => ((seed = (seed * 16807) % 2147483647) / 2147483647) * (b - a) + a;
  const rmsOf = (d, start, n) => {
    let e = 0;
    for (let i = 0; i < n; i++) e += (d[start + i] || 0) ** 2;
    return Math.sqrt(e / n + 1e-9);
  };
  // nahrávky tónů jsou různě hlasité: srovnají se podle první vteřiny
  const level = Object.fromEntries(
    Object.entries(NOTES).map(([id, [, onset]]) => [id, 0.1 / rmsOf(buf[id].getChannelData(0), Math.floor((onset || 0.03) * RATE) + 2000, Math.floor(RATE * 0.8))]),
  );

  /** Odezva prostoru: plynulý dozvuk, výšky mizí dřív než středy. */
  const space = (seconds, bright) => {
    const n = Math.floor(seconds * RATE);
    const out = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: RATE });
    for (let c = 0; c < 2; c++) {
      const d = out.getChannelData(c);
      let y = 0;
      let z = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        y += (bright * Math.exp(-3 * t) + 0.02) * (rnd(-1, 1) - y);
        z += 0.02 * (y - z);
        d[i] = (y - z) * Math.min(1, i / (RATE * 0.02)) * Math.exp(-6.2 * t);
      }
      const g = 1 / (rmsOf(d, 0, n) * Math.sqrt(n));
      for (let i = 0; i < n; i++) d[i] *= g;
    }
    return out;
  };
  const HALL = space(3.4, 0.32);
  const ROOM = space(0.32, 0.5);

  const desk = (seconds) => {
    const c = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
    const bus = (impulse) => {
      const g = c.createGain();
      if (!impulse) g.connect(c.destination);
      else {
        const v = c.createConvolver();
        v.normalize = false;
        v.buffer = impulse;
        g.connect(v).connect(c.destination);
      }
      return g;
    };
    return { c, dry: bus(), hall: bus(HALL), room: bus(ROOM) };
  };
  const filter = (c, type, frequency, gain = 0) => {
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.gain.value = gain;
    return f;
  };
  const chain = (...nodes) => nodes.reduce((a, b) => (a.connect(b), b));
  const sendTo = (x, node, bus, amount) => {
    const g = x.c.createGain();
    g.gain.value = amount;
    node.connect(g).connect(x[bus]);
  };

  // --- nástroje -----------------------------------------------------------------
  const BRIGHT = { piano: 6500, harp: 11000, violin: 5500, cello: 5500 };
  /** Tón z nejbližší nahrávky. `attack` = náběh, `hold` = kdy začne doznívat, `release` = jak dlouho. */
  const note = (x, instrument, midi, t, gain, { attack = 0.002, hold = 6, release = 1.2, pan = 0, send = 0.35, top = BRIGHT[instrument] } = {}) => {
    const near = (id) => Math.abs(NOTES[id][0] - midi);
    const id = Object.keys(NOTES).filter((k) => k.startsWith(instrument)).reduce((a, k) => (near(k) < near(a) ? k : a));
    const [pitch, onset] = NOTES[id];
    const { c } = x;
    const src = c.createBufferSource();
    src.buffer = buf[id];
    src.playbackRate.value = 2 ** ((midi - pitch) / 12);
    const amp = c.createGain();
    const g = gain * level[id];
    amp.gain.setValueAtTime(0, t);
    if (attack > 0.05) amp.gain.setValueCurveAtTime(Float32Array.from({ length: 48 }, (_, i) => g * Math.sin((i / 47) * (Math.PI / 2)) ** 2), t, attack);
    else amp.gain.linearRampToValueAtTime(g, t + attack);
    amp.gain.setTargetAtTime(0, t + Math.max(attack + 0.02, hold), release / 4);
    const place = c.createStereoPanner();
    place.pan.value = pan;
    chain(src, filter(c, "highpass", instrument === "piano" ? 90 : 120), filter(c, "lowpass", top), amp, place, x.dry);
    sendTo(x, place, "hall", send);
    src.start(t, Math.max(0, onset - 0.06));
  };
  /** Akord rozprostřený zleva doprava, tóny po sobě o `roll`. */
  const chord = (x, instrument, notes, t, gain, { roll = 0.012, ...o } = {}) =>
    notes.forEach((m, i) => note(x, instrument, m, t + i * roll, gain * (1 - i * 0.04), { ...o, pan: notes.length > 1 ? -0.35 + (0.7 * i) / (notes.length - 1) : 0 }));
  const harpRun = (x, notes, t, step, gain, width, send = 0.7) =>
    notes.forEach((m, i) => note(x, "harp", m, t + i * step, gain, { pan: width * ((2 * i) / (notes.length - 1) - 1), send, hold: 2.5 }));
  /** Mrak: harfa a housle bez úhozu, náhodně v čase i prostoru. */
  const cloud = (x, notes, t, count, spread, gain) => {
    for (let i = 0; i < count; i++) {
      note(x, rnd() < 0.55 ? "harp" : "violin", notes[Math.floor(rnd(0, notes.length))], t + spread * rnd() ** 1.4, gain * rnd(0.5, 1), {
        attack: rnd(0.08, 0.22), hold: rnd(0.25, 0.6), release: 1.2, pan: rnd(-0.8, 0.8), send: 1.1, top: 5200,
      });
    }
  };
  /** Rozsvícení prostoru: mrak nad smyčci, od úrovně 2 i s hloubkou. */
  const bloom = (x, tier) => {
    cloud(x, [[69], [69, 76], [69, 74, 76], [69, 74, 76, 81, 86], [69, 74, 76, 78, 81, 86, 88]][tier], 0.004, [2, 6, 14, 26, 44][tier], [0.1, 0.4, 0.7, 1.1, 1.6][tier], 0.14);
    chord(x, "violin", [[], [62], [62, 69], [62, 66, 69], [62, 66, 69, 76]][tier], 0.004, 0.2, { attack: 0.16, hold: 0.5 + tier * 0.55, release: 1.8, send: 0.9, roll: 0 });
    if (tier < 2) return;
    chord(x, "cello", [50, 57], 0.004, 0.2 + tier * 0.06, { attack: 0.07, hold: 0.5 + tier * 0.6, release: 2, send: 0.6, roll: 0 });
    note(x, "harp", 38, 0.004, 0.3 + tier * 0.1, { attack: 0.02, send: 0.6, top: 900, hold: 3 });
  };

  // --- karty a fólie --------------------------------------------------------------
  /** Výřez nahrávky [id, začátek, délka] jako jeden pohyb; hlasitost se srovná podle výřezu. */
  const cut = (x, [id, start, length], t, gain, { rate = 1, attack = 0.006, hold = 0.45, low = 220, high = 13000, body = 0, bodyAt = 900, air = -3, pan = 0, panTo = pan, room = 0.12 } = {}) => {
    const { c } = x;
    const src = c.createBufferSource();
    src.buffer = buf[id];
    src.playbackRate.value = rate;
    const seconds = length / rate;
    const g = (gain * 0.1) / rmsOf(buf[id].getChannelData(0), Math.floor(start * RATE), Math.floor(length * RATE));
    const amp = c.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(g, t + attack);
    amp.gain.setValueAtTime(g, t + Math.max(attack, seconds * hold));
    amp.gain.linearRampToValueAtTime(0, t + seconds);
    const place = c.createStereoPanner();
    place.pan.setValueAtTime(pan, t);
    place.pan.linearRampToValueAtTime(panTo, t + seconds);
    chain(src, filter(c, "highpass", low), filter(c, "peaking", bodyAt, body), filter(c, "highshelf", 6500, air), filter(c, "lowpass", high), amp, place, x.dry);
    sendTo(x, place, "room", room);
    src.start(t, start, length + 0.02);
  };
  /** Karta klouže po kartě: osm různých, vystřižených na samotný pohyb. */
  const SLIDES = [["cardSlide1", 0.105, 0.13], ["cardSlide2", 0, 0.15], ["cardSlide3", 0.02, 0.16], ["cardSlide4", 0.03, 0.17], ["cardSlide5", 0.045, 0.17], ["cardSlide6", 0.12, 0.14], ["cardSlide7", 0.29, 0.17], ["cardSlide8", 0.22, 0.18]];
  /** Karta dosedne. */
  const PLACES = [["cardPlace1", 0.09, 0.14], ["cardPlace2", 0.15, 0.1], ["cardPlace3", 0.36, 0.12], ["cardPlace4", 0.235, 0.17]];
  /** Nahrávky karet zůstávají skoro beze změny, úpravy by jim vzaly tělo. */
  const card = (x, take, t, gain, o = {}) => cut(x, take, t, gain, { attack: 0.002, hold: 0.7, low: 80, high: 16000, air: 0, room: 0.1, ...o });
  // živá místa v nahrávkách šustění
  const CRINKLE = [["1433", 10.2], ["1434", 2.35], ["1433", 2.2], ["1434", 0.7], ["1433", 13.8], ["1434", 3.75], ["1433", 10.85], ["1434", 5.8], ["1433", 11.55], ["1434", 7.75]];

  /** Zvuky: délka, hlasitost nejsilnějších 300 ms (dB) a co v nich hraje. */
  const sounds = {};
  const add = (name, seconds, db, mix, reverse = false) => (sounds[name] = { seconds, db, mix, reverse });

  // odhození je bez strany, tu doplní přehrávač podle směru letu
  SLIDES.forEach((slide, i) => add(`swipe${i}`, 0.32, -31.5, (x) => card(x, slide, 0.004, 0.6)));
  // vyjetí z obalu: tření o obal, vějíř karet a srovnání balíku
  add("deal", 1, -28.5, (x) => {
    card(x, ["cardTakeOutPackage2", 0.04, 0.5], 0.004, 0.22, { attack: 0.03, hold: 0.5 });
    card(x, ["cardFan1", 0.16, 0.5], 0.12, 0.5, { attack: 0.04, hold: 0.85 });
    card(x, PLACES[0], 0.62, 0.6);
    card(x, PLACES[3], 0.7, 0.3);
  });
  // otočení: karta se zvedne a za 0,28 s dosedne
  add("flip", 0.55, -31, (x) => {
    card(x, ["cardShove2", 0.16, 0.2], 0.004, 0.32, { attack: 0.02, hold: 0.4 });
    card(x, PLACES[3], 0.24, 0.6);
  });
  for (let i = 0; i < 3; i++)
    add(`tear${i}`, 1.15, -28, (x) => {
      cut(x, ["1431", 2, 0.5], 0.004, 1, { rate: [1, 0.94, 1.07][i], air: -2, hold: 0.55, room: 0.18, pan: -0.15, panTo: 0.2 });
      cut(x, [...CRINKLE[i * 2], 0.45], 0.02, 0.5, { rate: 0.8, high: 6000, body: 4, bodyAt: 700, hold: 0.4 });
      cut(x, [...CRINKLE[i * 2 + 1], 0.6], 0.3, 0.3, { pan: 0.2, air: -4, hold: 0.3, attack: 0.06 });
    });
  // kousky trhání pod prstem, přehrávač je klade za sebe podle rychlosti tahu
  CRINKLE.forEach(([id, start], i) => add(`rip${i}`, 0.2, -31, (x) => cut(x, [id, start + i * 0.03, 0.15], 0.004, 0.5, { rate: 0.95 + i * 0.02, hold: 0.35, attack: 0.008 })));
  add("pick", 0.45, -36, (x) => {
    cut(x, ["1434", 0.7, 0.22], 0.004, 0.5, { rate: 0.85, high: 5000, attack: 0.02 });
    card(x, PLACES[2], 0.06, 0.3);
  });
  add("added", 1.7, -27, (x) => {
    card(x, PLACES[1], 0.004, 0.7);
    chord(x, "piano", [69, 74], 0.16, 0.52, { hold: 0.5, release: 1 });
  });

  // --- odhalení: prostor se rozsvítí a do něj zazní klavír a harfa ---------------------
  add("hit0", 1.6, -31, (x) => {
    bloom(x, 0);
    chord(x, "piano", [62, 69], 0.004, 0.32, { hold: 0.4, release: 0.9, send: 0.6 });
  });
  add("hit1", 2.6, -25, (x) => {
    bloom(x, 1);
    chord(x, "piano", [57, 62, 69, 76], 0.03, 0.34, { hold: 0.9, release: 1.3, roll: 0.02, send: 0.55 });
  });
  add("hit2", 3.6, -21.5, (x) => {
    bloom(x, 2);
    chord(x, "piano", [50, 57, 64, 66, 73], 0.02, 0.42, { hold: 1.4, release: 1.6, roll: 0.022, send: 0.5 });
    note(x, "harp", 81, 0.16, 0.22, { send: 0.8, hold: 2 });
  });
  add("hit3", 4.8, -19, (x) => {
    bloom(x, 3);
    chord(x, "piano", [50, 57, 62, 66, 69, 76], 0.01, 0.48, { hold: 2, release: 2, roll: 0.024, send: 0.5 });
    harpRun(x, [62, 69, 74, 78, 81, 86], 0.14, 0.06, 0.22, 0.4);
  });
  add("hit4", 6.2, -17, (x) => {
    bloom(x, 4);
    chord(x, "piano", [50, 57, 62, 66, 69, 73, 76, 81], 0.004, 0.5, { hold: 3, release: 2.4, roll: 0.026, send: 0.5 });
    note(x, "cello", 62, 0.02, 0.2, { attack: 0.4, hold: 3, release: 2.6, send: 0.6 });
    harpRun(x, [50, 57, 62, 66, 69, 74, 76, 81, 86, 90], 0.1, 0.052, 0.26, 0.5, 0.8);
    note(x, "harp", 93, 1.2, 0.14, { send: 1, pan: 0.3 });
    note(x, "harp", 88, 1.7, 0.1, { send: 1, pan: -0.3 });
  });
  // god pack: tři akordy (G – A – D), poslední se otevře naplno
  add("god", 8.8, -16.5, (x) => {
    const step = (t, low, piano, violin, harp, last) => {
      const o = (release) => ({ hold: last ? 3.4 : 1.6, release: last ? 3 : release });
      note(x, "harp", low - 12, t, 0.7, { hold: 3 });
      chord(x, "piano", piano, t, 0.55, { hold: last ? 3.2 : 1.5, release: 2, roll: 0.02 });
      chord(x, "cello", [low, low + 7], t, 0.4, { attack: 0.15, send: 0.5, ...o(0.9) });
      chord(x, "violin", violin, t, 0.26, { attack: 0.3, send: 0.8, ...o(0.9) });
      harpRun(x, harp, t + 0.08, 0.05, 0.25, 0.4);
    };
    step(0.004, 55, [55, 62, 66, 69, 74], [66, 69, 74], [55, 62, 66, 71, 74, 78], false);
    step(1.5, 57, [57, 61, 64, 69, 76], [69, 73, 76], [57, 64, 69, 73, 76, 81], false);
    step(3, 50, [50, 57, 62, 66, 69, 76, 81], [66, 69, 74, 78, 81], [50, 57, 62, 66, 69, 74, 78, 81, 86, 90], true);
    cloud(x, [66, 71, 74, 78], 0.1, 14, 1, 0.1);
    cloud(x, [69, 73, 76, 81], 1.6, 14, 1, 0.1);
    cloud(x, [69, 74, 76, 78, 81, 86, 90], 3.05, 40, 1.8, 0.13);
  });
  // napětí: akord pozpátku, sílí až do konce souboru = okamžik odhalení
  for (let tier = 1; tier <= 4; tier++)
    add(`swell${tier}`, 1.2, [0, -28, -26, -24.5, -23][tier], (x) => {
      chord(x, "piano", [57, 64, 69, 73].slice(0, tier + 1), 0.004, 0.4, { hold: 0.5, release: 0.8, roll: 0, send: 0.7 });
      chord(x, "violin", tier > 2 ? [69, 76] : [69], 0.004, 0.3, { attack: 0.01, hold: 0.35, release: 1.1, send: 0.8 });
      if (tier > 1) note(x, "cello", 57, 0.004, 0.3, { attack: 0.01, hold: 0.4, release: 1, send: 0.5 });
      if (tier > 2) note(x, "harp", 81, 0.004, 0.2, { send: 0.9 });
    }, true);

  window.names = Object.keys(sounds);
  const rendered = {};
  window.render = async (name) => {
    const { seconds, db, mix, reverse } = sounds[name];
    seed = 11 + window.names.indexOf(name) * 7919;
    const x = desk(seconds);
    mix(x);
    const out = await x.c.startRendering();
    const ch = [out.getChannelData(0), out.getChannelData(1)];
    const n = out.length;
    if (reverse) ch.forEach((c) => c.reverse());
    const fadeIn = (reverse ? 0.15 : 0.001) * RATE;
    const fadeOut = (reverse ? 0.012 : Math.min(0.6, seconds * 0.3)) * RATE;
    for (const c of ch) for (let i = 0; i < n; i++) c[i] *= Math.min(1, i / fadeIn) * Math.min(1, (n - 1 - i) / fadeOut);
    let loudest = 0;
    const win = Math.min(n, Math.floor(0.3 * RATE));
    for (let i = 0; i <= n - win; i += 1000) loudest = Math.max(loudest, Math.hypot(rmsOf(ch[0], i, win), rmsOf(ch[1], i, win)) / Math.SQRT2);
    const g = 10 ** (db / 20) / loudest;
    // špičky nad 0,53 se měkce ohnou, 0,75 nepřekročí
    for (const c of ch)
      for (let i = 0; i < n; i++) {
        const v = c[i] * g;
        const a = Math.abs(v);
        c[i] = a < 0.525 ? v : Math.sign(v) * (0.525 + 0.225 * Math.tanh((a - 0.525) / 0.225));
      }
    rendered[name] = ch;
    return n;
  };

  /** Složí zvuky za sebe (první je značka pro srovnání zpoždění kodeku) a zakóduje do AAC. */
  window.encode = async (list, { mark, gap, bitrate }) => {
    const at = {};
    let n = Math.round((mark + 0.25) * RATE);
    for (const name of list) {
      at[name] = [n / RATE, rendered[name][0].length / RATE];
      n += rendered[name][0].length + Math.round(gap * RATE);
    }
    const ch = [new Float32Array(n), new Float32Array(n)];
    for (const c of ch) for (let i = 0; i < 400; i++) c[Math.round(mark * RATE) + i] = 0.7 * Math.sin(i * 0.45) * (1 - i / 400);
    for (const name of list) rendered[name].forEach((c, k) => ch[k].set(c, Math.round(at[name][0] * RATE)));
    const parts = [];
    let failed = null;
    const encoder = new AudioEncoder({
      output: (chunk) => {
        const b = new Uint8Array(chunk.byteLength);
        chunk.copyTo(b);
        parts.push(b);
      },
      error: (e) => (failed = e),
    });
    encoder.configure({ codec: "mp4a.40.2", sampleRate: RATE, numberOfChannels: 2, bitrate, aac: { format: "adts" } });
    const STEP = 4096;
    for (let i = 0; i < n; i += STEP) {
      const frames = Math.min(STEP, n - i);
      const data = new Float32Array(frames * 2);
      ch.forEach((c, k) => data.set(c.subarray(i, i + frames), k * frames));
      encoder.encode(new AudioData({ format: "f32-planar", sampleRate: RATE, numberOfFrames: frames, numberOfChannels: 2, timestamp: Math.round((i / RATE) * 1e6), data }));
    }
    await encoder.flush();
    if (failed) throw failed;
    return { at, bytes: toBase64(new Uint8Array(await new Blob(parts).arrayBuffer())) };
  };
  const toBase64 = (u) => {
    let s = "";
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(s);
  };
  /** WAV k poslechu (16 bitů stereo). */
  window.wav = (name) => {
    const ch = rendered[name];
    const n = ch[0].length;
    const v = new DataView(new ArrayBuffer(44 + n * 4));
    const text = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    text(0, "RIFF");
    v.setUint32(4, 36 + n * 4, true);
    text(8, "WAVEfmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 2, true);
    v.setUint32(24, RATE, true);
    v.setUint32(28, RATE * 4, true);
    v.setUint16(32, 4, true);
    v.setUint16(34, 16, true);
    text(36, "data");
    v.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) ch.forEach((c, k) => v.setInt16(44 + i * 4 + k * 2, Math.round(c[i] * 32767), true));
    return toBase64(new Uint8Array(v.buffer));
  };
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  // WebCodecs jsou jen na zabezpečené adrese; stránka je prázdná a nic se nestahuje
  await page.route("https://studio.test/", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
  await page.goto("https://studio.test/");
  await page.evaluate(studio, { files, NOTES });
  const names = await page.evaluate(() => window.names);
  for (const name of names) await page.evaluate((n) => window.render(n), name);
  if (wavDir) {
    await mkdir(wavDir, { recursive: true });
    for (const name of names) await writeFile(join(wavDir, `${name}.wav`), Buffer.from(await page.evaluate((n) => window.wav(n), name), "base64"));
  }

  const isMusic = (n) => /^(hit|god|swell)/.test(n);
  const MARK = 0.1;
  const sprites = [];
  for (const [id, list, bitrate] of [
    ["cards", names.filter((n) => !isMusic(n)), 160_000],
    ["music", names.filter(isMusic), 128_000],
  ]) {
    const { at, bytes } = await page.evaluate(([l, o]) => window.encode(l, o), [list, { mark: MARK, gap: 0.12, bitrate }]);
    const file = `${id}-${VERSION}.aac`;
    const data = Buffer.from(bytes, "base64");
    if (VERSION > 1) await rm(join(ROOT, "public/sfx", `${id}-${VERSION - 1}.aac`), { force: true });
    await writeFile(join(ROOT, "public/sfx", file), data);
    console.log(file, `${Math.round(data.length / 1024)} kB`, `${list.length} zvuků`);
    sprites.push({ file, at });
  }
  const round = (v) => Number(v.toFixed(4));
  const body = sprites
    .map(({ file, at }) => `  {\n    file: "${file}",\n    at: {\n${Object.entries(at).map(([n, [s, d]]) => `      ${n}: [${round(s)}, ${round(d)}],`).join("\n")}\n    },\n  },`)
    .join("\n");
  await writeFile(
    join(ROOT, "src/ui/sfx/sprite.ts"),
    `// Vygenerováno skriptem scripts/build-sfx.mjs, neupravovat ručně.\n\n/** Kde v souboru leží značka pro srovnání zpoždění kodeku (s). */\nexport const MARK = ${MARK};\n\n/** Soubory v public/sfx a v nich zvuky: [začátek, délka] ve vteřinách. */\nexport const SPRITES: readonly { file: string; at: Record<string, readonly [number, number]> }[] = [\n${body}\n];\n`,
  );
} finally {
  await browser.close();
}
