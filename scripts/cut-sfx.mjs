// Nastříhá krátké zvuky aplikace z původních nahrávek (WAV) do public/sfx.
// Nahrávky v repozitáři nejsou (velikost), odkud jsou, píše public/sfx/CREDITS.md.
//
//   node scripts/cut-sfx.mjs <složka s 1431.wav, 1433.wav, 1434.wav>
//
// Každý výřez: horní propust (dunění mikrofonu), zjemnění výšek (nahrávky jsou snímané
// zblízka a na telefonu by syčely), převod na 32 kHz, náběh a doznění, srovnaná špička,
// 16bitové mono – to přehraje každý prohlížeč včetně Safari. Když výřez změníš, dej mu
// nový název (service worker drží soubory podle názvu) a uprav src/ui/sfx/samples.ts.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "sfx");
const RATE = 32000;
const PEAK = 0.8;

/** [název, nahrávka, začátek (s), délka (s), doznění (s)]; místa jsou nalezená měřením nástupů. */
const CUTS = [
  // jediné skutečné roztržení v nahrávce 1431 (prasknutí sváru ve 2,00 s)
  ["tear-1", 1431, 1.995, 0.5, 0.2],
  // husté mačkání: došustění obalu po roztržení
  ["foil-1", 1434, 2.34, 0.55, 0.3],
  ["foil-2", 1434, 5.78, 0.55, 0.3],
  ["foil-3", 1433, 10.86, 0.55, 0.3],
  // jednotlivé lomy pro trhání prstem
  ["rip-1", 1433, 8.523, 0.1, 0.05],
  ["rip-2", 1433, 10.641, 0.12, 0.05],
  ["rip-3", 1433, 11.591, 0.12, 0.06],
  ["rip-4", 1433, 14.019, 0.12, 0.05],
  ["rip-5", 1434, 0.675, 0.12, 0.05],
  ["rip-6", 1434, 4.229, 0.12, 0.06],
  ["rip-7", 1434, 6.191, 0.12, 0.05],
  ["rip-8", 1434, 6.565, 0.1, 0.05],
];

/** PCM WAV (16 nebo 24 bitů) → mono −1…1. Prochází bloky, hlavička nemusí mít pevnou délku. */
function decode(file) {
  let format;
  for (let at = 12; at + 8 <= file.length; ) {
    const id = file.toString("latin1", at, at + 4);
    const size = file.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === "fmt ") {
      format = { channels: file.readUInt16LE(body + 2), rate: file.readUInt32LE(body + 4), bytes: file.readUInt16LE(body + 14) / 8 };
    } else if (id === "data") {
      const { channels, rate, bytes } = format;
      const frame = bytes * channels;
      const count = Math.floor(Math.min(size, file.length - body) / frame);
      const data = new Float32Array(count);
      for (let i = 0; i < count; i++) data[i] = file.readIntLE(body + i * frame, bytes) / 2 ** (bytes * 8 - 1);
      return { data, rate };
    }
    at = body + size + (size & 1);
  }
  throw new Error("WAV bez dat");
}

function biquad(x, [b0, b1, b2, a0, a1, a2]) {
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    y[i] = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = y[i];
  }
  return y;
}

function highpass(x, freq, rate) {
  const w = (2 * Math.PI * freq) / rate;
  const c = Math.cos(w);
  const alpha = Math.sin(w) / Math.SQRT2;
  return biquad(x, [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + alpha, -2 * c, 1 - alpha]);
}

/** Polička: výšky nad `freq` změní o `gain` dB. */
function highshelf(x, freq, gain, rate) {
  const a = 10 ** (gain / 40);
  const w = (2 * Math.PI * freq) / rate;
  const c = Math.cos(w);
  const k = 2 * Math.sqrt(a) * (Math.sin(w) / Math.SQRT2);
  return biquad(x, [
    a * (a + 1 + (a - 1) * c + k),
    -2 * a * (a - 1 + (a + 1) * c),
    a * (a + 1 + (a - 1) * c - k),
    a + 1 - (a - 1) * c + k,
    2 * (a - 1 - (a + 1) * c),
    a + 1 - (a - 1) * c - k,
  ]);
}

/** Převod vzorkovací frekvence okénkovaným sinc filtrem (výšky nad polovinou odřízne). */
function resample(x, from, to) {
  const ratio = from / to;
  const cut = Math.min(1, 1 / ratio) * 0.95;
  const reach = Math.ceil(24 / cut);
  return Float32Array.from({ length: Math.floor(x.length / ratio) }, (_, n) => {
    const at = n * ratio;
    let sum = 0;
    for (let i = Math.ceil(at - reach); i <= at + reach; i++) {
      const d = at - i;
      const s = d === 0 ? 1 : Math.sin(Math.PI * cut * d) / (Math.PI * cut * d);
      sum += (x[i] ?? 0) * s * cut * (0.5 + 0.5 * Math.cos((Math.PI * d) / reach));
    }
    return sum;
  });
}

function encode(data) {
  const wav = Buffer.alloc(44 + data.length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(data.length * 2, 40);
  data.forEach((v, i) => wav.writeInt16LE(Math.round(v * 32767), 44 + i * 2));
  return wav;
}

const source = process.argv[2];
if (!source) {
  console.error("Použití: node scripts/cut-sfx.mjs <složka s nahrávkami>");
  process.exit(1);
}
const takes = new Map();
for (const id of new Set(CUTS.map((c) => c[1]))) {
  const { data, rate } = decode(await readFile(join(source, `${id}.wav`)));
  takes.set(id, { rate, data: highshelf(highpass(data, 160, rate), 6500, -5, rate) });
}
await mkdir(OUT, { recursive: true });
let total = 0;
for (const [name, id, start, seconds, release] of CUTS) {
  const { data, rate } = takes.get(id);
  const cut = resample(data.subarray(Math.round(start * rate), Math.round((start + seconds) * rate)), rate, RATE);
  const attack = RATE * 0.0015;
  const tail = RATE * release;
  for (let i = 0; i < cut.length; i++) {
    cut[i] *= Math.min(1, i / attack) * Math.min(1, (cut.length - 1 - i) / tail) ** 1.5;
  }
  const peak = cut.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const wav = encode(cut.map((v) => (v * PEAK) / peak));
  await writeFile(join(OUT, `${name}.wav`), wav);
  total += wav.length;
  console.log(`${name}.wav  ${(wav.length / 1024).toFixed(1)} kB`);
}
console.log(`celkem ${(total / 1024).toFixed(0)} kB`);
