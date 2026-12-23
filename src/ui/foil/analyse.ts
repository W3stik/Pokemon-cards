// Rozbor obrázku karty: kde je asi Pokémon, kde drobný text a jak je která plocha světlá.
// Fólie na skutečné kartě leží pod inkoustem a pod Pokémonem bývá krycí bílá; masky k tomu
// žádný zdroj nedává, tak se odhadnou z obrázku. Výsledek je malá textura:
//   R = rozmazaný jas (podle něj obtékají linky reliéfu)
//   G = Pokémon (jak moc se místo liší od okraje ilustrace)
//   B = neklidné místo (text, drobná kresba): tam fólie nepřekáží čtení
import type { Layout } from "./finish";

export const MAP_W = 128;
export const MAP_H = 176;

/** Rozmazání klouzavým průměrem, dvakrát po sobě (skoro Gauss). */
function blur(src: Float32Array, w: number, h: number, r: number): Float32Array<ArrayBuffer> {
  let a = Float32Array.from(src);
  let b = new Float32Array(a.length);
  const pass = (n: number, count: number, step: number, stride: number) => {
    for (let c = 0; c < count; c++) {
      const o = c * stride;
      let sum = 0;
      const at = (i: number) => a[o + Math.min(n - 1, Math.max(0, i)) * step];
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) {
        b[o + i * step] = sum / (2 * r + 1);
        sum += at(i + r + 1) - at(i - r);
      }
    }
    [a, b] = [b, a];
  };
  for (let k = 0; k < 2; k++) {
    pass(w, h, 1, w);
    pass(h, w, w, 1);
  }
  return a;
}

/**
 * Jak moc se místo liší od okraje výřezu: nejmenší „převýšení“ barvy na cestě od okraje
 * (minimum barrier distance, rastrové průchody). Pozadí se s okrajem spojí hladce, postava ne.
 */
export function barrier(channel: Float32Array, w: number, h: number): Float32Array {
  const n = w * h;
  const dist = new Float32Array(n).fill(1e9);
  const hi = Float32Array.from(channel);
  const lo = Float32Array.from(channel);
  for (let i = 0; i < n; i++) {
    const x = i % w;
    const y = (i / w) | 0;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) dist[i] = 0;
  }
  const relax = (i: number, j: number) => {
    const v = channel[i];
    const u = Math.max(hi[j], v);
    const l = Math.min(lo[j], v);
    if (u - l < dist[i]) {
      dist[i] = u - l;
      hi[i] = u;
      lo[i] = l;
    }
  };
  for (let k = 0; k < 3; k++) {
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        relax(y * w + x, (y - 1) * w + x);
        relax(y * w + x, y * w + x - 1);
      }
    for (let y = h - 2; y > 0; y--)
      for (let x = w - 2; x > 0; x--) {
        relax(y * w + x, (y + 1) * w + x);
        relax(y * w + x, y * w + x + 1);
      }
  }
  return dist;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Smaže ostrůvky menší než `share` plochy: hvězdy a jiskry v pozadí nejsou postava. */
function dropSpecks(figure: Float32Array, w: number, h: number, share: number) {
  const seen = new Uint8Array(figure.length);
  const stack: number[] = [];
  for (let start = 0; start < figure.length; start++) {
    if (seen[start] || figure[start] < 0.12) continue;
    const island: number[] = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      island.push(i);
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= figure.length || seen[j] || figure[j] < 0.12) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    if (island.length < share * w * h) for (const i of island) figure[i] = 0;
  }
}

/**
 * Rozbor po krocích: celý trvá na telefonu desítky ms, mezi kroky se proto stihne snímek.
 * `pixels` = obrázek karty zmenšený na MAP_W × MAP_H (RGBA).
 */
export function* analysis(pixels: Uint8ClampedArray, layout: Layout): Generator<void, Uint8Array<ArrayBuffer>, void> {
  const n = MAP_W * MAP_H;
  const luma = new Float32Array(n);
  const rgb = [0, 1, 2].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) rgb[c][i] = pixels[i * 4 + c] / 255;
    luma[i] = 0.3 * rgb[0][i] + 0.59 * rgb[1][i] + 0.11 * rgb[2][i];
  }

  // neklidná místa: velké skoky jasu mezi sousedy
  const edges = new Float32Array(n);
  for (let y = 0; y < MAP_H - 1; y++)
    for (let x = 0; x < MAP_W - 1; x++) {
      const i = y * MAP_W + x;
      edges[i] = Math.abs(luma[i + 1] - luma[i]) + Math.abs(luma[i + MAP_W] - luma[i]);
    }
  const busy = blur(edges, MAP_W, MAP_H, 1);
  const height = blur(luma, MAP_W, MAP_H, 3);
  yield;

  // postava: jen v okně ilustrace, u karet přes celou plochu v horní části nad texty
  const [x0, y0, x1, y1] = layout.window ?? [0.05, 0.1, 0.95, 0.72];
  const left = Math.round(x0 * MAP_W);
  const top = Math.round(y0 * MAP_H);
  const w = Math.round(x1 * MAP_W) - left;
  const h = Math.round(y1 * MAP_H) - top;
  const total = new Float32Array(w * h);
  for (const channel of rgb) {
    const part = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) part[y * w + x] = channel[(top + y) * MAP_W + left + x];
    const d = barrier(blur(part, w, h, 1), w, h);
    for (let i = 0; i < total.length; i++) total[i] += d[i];
    yield;
  }
  const peak = total.slice().sort()[Math.floor(total.length * 0.93)] || 1;
  // postava bývá uprostřed: u krajů výřezu se odhad tlumí
  const figure = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (x / w - 0.5) / 0.56;
      const dy = (y / h - 0.52) / 0.62;
      figure[y * w + x] = smooth(0.3, 0.68, total[y * w + x] / peak) * (1 - smooth(0.62, 1.05, Math.hypot(dx, dy)));
    }
  dropSpecks(figure, w, h, 0.025);
  const subject = blur(figure, w, h, 1);

  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    out[i * 4] = Math.round(255 * Math.min(1, height[i]));
    out[i * 4 + 2] = Math.round(255 * smooth(0.05, 0.3, busy[i]));
    out[i * 4 + 3] = 255;
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) out[((top + y) * MAP_W + left + x) * 4 + 1] = Math.round(255 * smooth(0.15, 0.75, subject[y * w + x]));
  return out;
}

/** Rozbor najednou. */
export function analyse(pixels: Uint8ClampedArray, layout: Layout): Uint8Array<ArrayBuffer> {
  const steps = analysis(pixels, layout);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}
