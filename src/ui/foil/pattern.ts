// Vzory vyražené do fólie reverse holo: kreslí se jednou na plátno a do shaderu jdou jako
// textura. Červená = tón plošky (světlé a tmavé plošky se leskou pod jiným úhlem),
// zelená = znak nebo obrys, modrá = náhodné číslo plošky.
// Znaky typů jsou vlastní jednoduché tvary, ne kopie oficiálních symbolů.
import type { Stamp } from "./finish";

export const STAMP_W = 512;
export const STAMP_H = 715;

type Ctx = CanvasRenderingContext2D;

/** Malý generátor náhodných čísel se semínkem: vzor je pokaždé stejný, jako skutečná raznice. */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const color = (tone: number, mark = 0, id = 0.5) => `rgb(${Math.round(tone * 255)} ${Math.round(mark * 255)} ${Math.round(id * 255)})`;

/** Cesty znaků typů ve čtverci −1 až 1. */
const SYMBOLS: Record<string, string> = {
  Grass: "M0-1C.75-.6.85.2.1.7L.06 1H-.1L-.06.7C-.85.25-.75-.55 0-1ZM-.03.45L.02-.55L.06.45Z",
  Fire: "M.05-1C.2-.5.75-.25.72.35C.7.8.35 1 0 1C-.4 1-.72.75-.72.3C-.72 0-.5-.15-.42-.45C-.25-.35-.2-.2-.2-.05C.05-.3.12-.6.05-1ZM0 .8C.22.8.34.62.3.42C.27.25.1.15.06-.02C-.1.12-.3.3-.3.5C-.3.68-.18.8 0 .8Z",
  Water: "M0-1C.3-.45.7-.05.7.38C.7.75.38 1 0 1C-.38 1-.7.75-.7.38C-.7-.05-.3-.45 0-1ZM-.45.4C-.42.65-.25.78-.02.8C-.2.68-.3.55-.3.38Z",
  Lightning: "M.3-1L-.6.15H-.08L-.35 1L.62-.2H.08Z",
  Psychic: "M-1 .05C-.6-.5-.25-.65 0-.65S.6-.5 1 .05C.6.5.3.65 0 .65S-.6.5-1 .05ZM0-.4A.42.42 0 1 0 .01-.4ZM0-.17A.2.2 0 1 1-.01-.17Z",
  Fighting: "M-.75-.35C-.75-.6-.4-.6-.38-.42C-.35-.72 0-.72.02-.46C.05-.72.4-.7.4-.42C.45-.62.76-.56.76-.3V.3C.76.75.4.95 0 .95S-.75.7-.75.25ZM-.55.08H.3V.24H-.4Z",
  Darkness: "M.35-.95A1 1 0 1 0 .35.95A.98.98 0 0 1 .35-.95Z",
  Metal: "M-.5-.87H.5L1 0L.5.87H-.5L-1 0ZM0-.45A.45.45 0 1 0 .01-.45Z",
  Dragon: "M-.9-.7C-.2-.9.6-.7.9-.1C.6-.3.3-.3.1-.2C.5.1.5.6.1.95C.2.5 0 .2-.35.1C-.3.35-.5.6-.8.65C-.55.3-.6-.2-.9-.7Z",
  Colorless: "M0-1L.24-.42L.87-.5L.48 0L.87.5L.24.42L0 1L-.24.42L-.87.5L-.48 0L-.87-.5L-.24-.42Z",
};

const ball = "M0-1A1 1 0 1 1-.01-1ZM0-.84A.84.84 0 0 0-.83-.1H-.3A.31.31 0 0 1 .3-.1H.83A.84.84 0 0 0 0-.84ZM-.83.1A.84.84 0 0 0 .83.1H.3A.31.31 0 0 1-.3.1ZM0-.18A.18.18 0 1 0 .01-.18Z";
const letterM = "M-.36-.36V-.72H-.24L0-.5L.24-.72H.36V-.36H.24V-.54L0-.32L-.24-.54V-.36Z";

function shape(ctx: Ctx, path: string, x: number, y: number, r: number, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(r, r);
  ctx.fill(new Path2D(path), "evenodd");
  ctx.restore();
}

/** Nepravidelné oblé kaménky: buňky kolem rozházených bodů, zaoblené přes středy hran. */
function pebbles(ctx: Ctx, rnd: () => number, step: number, shrink: number, paint: (x: number, y: number, path: () => void) => void) {
  const pts: [number, number][] = [];
  const cols = Math.ceil(STAMP_W / step) + 2;
  const rows = Math.ceil(STAMP_H / (step * 0.87)) + 2;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) pts.push([(i - 0.5 + (j % 2) / 2 + (rnd() - 0.5) * 0.62) * step, (j - 0.5 + (rnd() - 0.5) * 0.62) * step * 0.87]);
  pts.forEach(([x, y], n) => {
    let poly: [number, number][] = [[-step * 1.4, -step * 1.4], [step * 1.4, -step * 1.4], [step * 1.4, step * 1.4], [-step * 1.4, step * 1.4]];
    for (const [k, [qx, qy]] of pts.entries()) {
      const dx = qx - x;
      const dy = qy - y;
      const d2 = dx * dx + dy * dy;
      if (k === n || d2 > step * step * 6) continue;
      const side = (p: [number, number]) => p[0] * dx + p[1] * dy - d2 / 2;
      const cut: [number, number][] = [];
      poly.forEach((a, i) => {
        const b = poly[(i + 1) % poly.length];
        const sa = side(a);
        const sb = side(b);
        if (sa <= 0) cut.push(a);
        if (sa * sb < 0) cut.push([a[0] + ((b[0] - a[0]) * sa) / (sa - sb), a[1] + ((b[1] - a[1]) * sa) / (sa - sb)]);
      });
      poly = cut;
    }
    if (poly.length < 3) return;
    paint(x, y, () => {
      ctx.beginPath();
      const at = (i: number) => poly[(i + poly.length) % poly.length];
      const mid = (i: number): [number, number] => [x + ((at(i)[0] + at(i + 1)[0]) / 2) * shrink, y + ((at(i)[1] + at(i + 1)[1]) / 2) * shrink];
      ctx.moveTo(...mid(-1));
      for (let i = 0; i < poly.length; i++) ctx.quadraticCurveTo(x + at(i)[0] * shrink, y + at(i)[1] * shrink, ...mid(i));
      ctx.fill();
    });
  });
}

/** Scarlet & Violet: kaménky a znaky typu, vpravo velký medailon. */
function drawPebbles(ctx: Ctx, symbol: string) {
  const rnd = random(151);
  ctx.fillStyle = color(0.3);
  ctx.fillRect(0, 0, STAMP_W, STAMP_H);
  const marks: [number, number, number, number][] = [];
  pebbles(ctx, rnd, 47, 0.86, (x, y, path) => {
    ctx.fillStyle = color(0.62 + 0.18 * rnd(), 0, rnd());
    if (rnd() < 0.24) marks.push([x, y, 13 + 34 * rnd() ** 2, (rnd() - 0.5) * 1.2]);
    else path();
  });
  for (const [x, y, r, a] of marks) {
    ctx.fillStyle = color(0.3);
    ctx.beginPath();
    ctx.arc(x, y, r * 1.12, 0, 7);
    ctx.fill();
    ctx.fillStyle = color(0.85, 0.5, 0.7);
    shape(ctx, symbol, x, y, r, a);
  }
  // medailon
  const cx = 0.73 * STAMP_W;
  const cy = 0.67 * STAMP_H;
  const R = 0.19 * STAMP_W;
  ctx.fillStyle = color(0.3);
  ctx.beginPath();
  ctx.arc(cx, cy, R + 7, 0, 7);
  ctx.fill();
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const w = Math.PI / n;
    const at = (r: number, b: number): [number, number] => [cx + Math.cos(b) * r, cy + Math.sin(b) * r];
    ctx.fillStyle = color(i % 2 ? 0.78 : 0.52, 0, i / n);
    ctx.beginPath();
    ctx.moveTo(...at(R * 0.7, a - w * 0.92));
    ctx.lineTo(...at(R * 0.93, a - w * 0.92));
    ctx.lineTo(...at(R * 1.04, a));
    ctx.lineTo(...at(R * 0.93, a + w * 0.92));
    ctx.lineTo(...at(R * 0.7, a + w * 0.92));
    ctx.fill();
    ctx.fillStyle = color(0.25, 0.3, 0.2);
    shape(ctx, symbol, ...at(R * 0.83, a), 7.5, a + Math.PI / 2);
  }
  ctx.fillStyle = color(0.55, 0, 0.4);
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.65, 0, 7);
  ctx.fill();
  ctx.fillStyle = color(0.92, 1, 0.8);
  shape(ctx, symbol, cx, cy, R * 0.47);
}

/** Sword & Shield: sloupce šipek se znakem typu, každá v jiném tónu. */
function drawArrows(ctx: Ctx, symbol: string) {
  const rnd = random(202);
  ctx.fillStyle = color(0.36);
  ctx.fillRect(0, 0, STAMP_W, STAMP_H);
  const w = 0.125 * STAMP_W;
  const tall = 0.18 * STAMP_W;
  const tip = 0.052 * STAMP_W;
  const tones = [0.3, 0.48, 0.66, 0.86];
  for (let i = -1; i < 9; i++) {
    for (let j = -1; j < 10; j++) {
      const x = (i + 0.02) * w + 0.02 * STAMP_W;
      const y = j * tall + (i & 1 ? tall / 2 : 0);
      ctx.fillStyle = color(tones[Math.floor(rnd() * 4)], 0, rnd());
      ctx.beginPath();
      ctx.moveTo(x + 1.5, y + tip);
      ctx.lineTo(x + w / 2, y + 1);
      ctx.lineTo(x + w - 1.5, y + tip);
      ctx.lineTo(x + w - 1.5, y + tip + tall - 3);
      ctx.lineTo(x + w / 2, y + tall - 2);
      ctx.lineTo(x + 1.5, y + tip + tall - 3);
      ctx.fill();
      ctx.fillStyle = color(0.12, 0.6, 0.1);
      shape(ctx, symbol, x + w / 2, y + tip * 0.5 + tall * 0.52, 0.032 * STAMP_W);
    }
  }
}

/** Jeden velký znak za textem útoků, jinak čistý kov. */
function drawEmblem(ctx: Ctx, path: string, master: boolean) {
  ctx.fillStyle = color(0.42);
  ctx.fillRect(0, 0, STAMP_W, STAMP_H);
  ctx.fillStyle = color(0.86, 0.6, 0.6);
  shape(ctx, path, 0.5 * STAMP_W, 0.68 * STAMP_H, 0.2 * STAMP_W);
  if (master) shape(ctx, letterM, 0.5 * STAMP_W, 0.68 * STAMP_H, 0.2 * STAMP_W);
}

/** Prismatic Evolutions: mozaika krystalů a obrys míčku. */
function drawMosaic(ctx: Ctx, master: boolean) {
  const rnd = random(815);
  ctx.fillStyle = color(0.35, 0, 0.5);
  ctx.fillRect(0, 0, STAMP_W, STAMP_H);
  pebbles(ctx, rnd, 42, 0.94, (_x, _y, path) => {
    ctx.fillStyle = color(0.4 + 0.6 * rnd(), 0, rnd());
    path();
  });
  const x = 0.49 * STAMP_W;
  const y = 0.67 * STAMP_H;
  const r = 0.2 * STAMP_W;
  ctx.fillStyle = color(0.72, 0, 0.5);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fill();
  ctx.fillStyle = color(0.16, 1, 0.5);
  shape(ctx, ball, x, y, r);
  if (master) shape(ctx, letterM, x, y, r);
}

/** Vzor na plátně STAMP_W × STAMP_H; `type` je typ Pokémona (u trenérů míček). */
export function drawStamp(stamp: Stamp, type: string | undefined): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = STAMP_W;
  canvas.height = STAMP_H;
  const ctx = canvas.getContext("2d")!;
  const symbol = type ? (SYMBOLS[type] ?? SYMBOLS.Colorless) : ball;
  if (stamp === "pebbles") drawPebbles(ctx, symbol);
  else if (stamp === "arrows") drawArrows(ctx, symbol);
  else if (stamp === "energy") drawEmblem(ctx, symbol, false);
  else if (stamp === "ball" || stamp === "masterball") drawEmblem(ctx, ball, stamp === "masterball");
  else drawMosaic(ctx, stamp === "masterball-mosaic");
  return canvas;
}
