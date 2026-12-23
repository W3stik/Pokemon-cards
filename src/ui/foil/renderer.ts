// Vykreslení jedné karty ve WebGL 2, bez knihovny: líc s fólií a hrana jako skutečné
// těleso se zaoblenými rohy. Rub je obyčejný prvek pod plátnem (server s jeho obrázkem čtení
// bodů nepovoluje). Umí kartu v prostoru (detail) i plochou přes celé plátno, když ji
// natáčí CSS (karta na balíku). Kdo plátno zrovna má a kdy se kreslí, řeší stage.ts.
import { MAP_H, MAP_W } from "./analyse";
import type { Finish, Layout } from "./finish";
import { fragmentSource, VERTEX } from "./shader";

/** Rozměry karty v mm. Tloušťka je o chlup větší než skutečných 0,32, aby byla hrana vidět. */
const HALF_W = 31.5;
const HALF_H = 44;
const RADIUS = 3;
const HALF_T = 0.21;
/** Vzdálenost oka v mm. */
const EYE = 330;

/** O kolik je plátno v detailu větší než karta: při natočení bližší hrana vyčnívá. */
export const BODY_MARGIN = { x: 0.085, y: 0.16 };

const STEPS = 9;

/** Obrys karty po obvodu proti směru hodin: poloha a normála. */
function outline() {
  const pts: { x: number; y: number; nx: number; ny: number }[] = [];
  const corners = [
    [1, 1, 0],
    [-1, 1, 1],
    [-1, -1, 2],
    [1, -1, 3],
  ];
  for (const [sx, sy, quarter] of corners)
    for (let i = 0; i <= STEPS; i++) {
      const a = ((quarter + i / STEPS) * Math.PI) / 2;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      pts.push({ x: sx * (HALF_W - RADIUS) + nx * RADIUS, y: sy * (HALF_H - RADIUS) + ny * RADIUS, nx, ny });
    }
  return pts;
}

/** Síť karty: vějíř líce a pás hrany; na vrchol poloha, normála a díl. */
function mesh() {
  const ring = outline();
  const data: number[] = [];
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, part: number) => data.push(x, y, z, nx, ny, nz, part);
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    put(0, 0, HALF_T, 0, 0, 1, 0);
    put(a.x, a.y, HALF_T, 0, 0, 1, 0);
    put(b.x, b.y, HALF_T, 0, 0, 1, 0);
  });
  const front = data.length / 7;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    for (const [p, z] of [[a, -HALF_T], [b, -HALF_T], [a, HALF_T], [a, HALF_T], [b, -HALF_T], [b, HALF_T]] as const) put(p.x, p.y, z, p.nx, p.ny, 0, 1);
  });
  return { data: new Float32Array(data), front, all: data.length / 7 };
}

/** Karta nahraná do grafické karty. */
export interface CardTexture {
  image: WebGLTexture;
  map: WebGLTexture;
  /** Poměr stran obrázku (šířka / výška). */
  ratio: number;
}

export interface Scene {
  card: CardTexture;
  finish: Finish;
  layout: Layout;
  stamp: WebGLTexture | null;
  /** Natočení ve stupních jako v CSS: rotateX(rx) rotateY(ry). */
  rx: number;
  ry: number;
  /** true = těleso s okrajem kolem (BODY_MARGIN), false = plochá karta přes celé plátno. */
  body: boolean;
  lamps: 1 | 2;
}

export interface Renderer {
  /**
   * Je shader pro tenhle povrch přeložený? První dotaz překlad spustí; běží mimo hlavní
   * vlákno, kde to prohlížeč umí.
   */
  ready(finish: Finish): boolean;
  upload(image: TexImageSource, width: number, height: number, map: Uint8Array<ArrayBuffer>): CardTexture;
  uploadPicture(image: TexImageSource): WebGLTexture;
  free(texture: WebGLTexture): void;
  draw(scene: Scene): void;
}

/** Jak moc je karta odkloněná od oka: v klidu zůstává čistý tisk, fólie ožívá s náklonem. */
export function liveliness(rx: number, ry: number): number {
  const facing = Math.abs(Math.cos((rx * Math.PI) / 180) * Math.cos((ry * Math.PI) / 180));
  const angle = (Math.acos(Math.min(1, facing)) * 180) / Math.PI;
  const t = Math.min(1, angle / 11);
  return 0.1 + 0.9 * t * t * (3 - 2 * t);
}

/** Otočení karty po řádcích, y nahoru, z k divákovi. */
function rotation(rx: number, ry: number) {
  const a = (rx * Math.PI) / 180;
  const b = (ry * Math.PI) / 180;
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  // CSS má osu y dolů: kladné rotateX odklání horní okraj od diváka
  return [cb, 0, sb, -sa * sb, ca, sa * cb, -ca * sb, -sa, ca * cb];
}

type Uniforms = Record<string, WebGLUniformLocation | null>;

export function createRenderer(gl: WebGL2RenderingContext): Renderer {
  const parallel = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
  const anisotropy = gl.getExtension("EXT_texture_filter_anisotropic");

  const { data, front, all } = mesh();
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const ATTRIBUTES = [["aPos", 3, 0], ["aNormal", 3, 12], ["aPart", 1, 24]] as const;
  ATTRIBUTES.forEach(([, size, offset], at) => {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, 28, offset);
  });
  gl.enable(gl.CULL_FACE);

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  const vertex = compile(gl.VERTEX_SHADER, VERTEX);

  // Každá fólie má vlastní krátký shader; přeloží se, až je poprvé potřeba.
  const programs = new Map<string, { program: WebGLProgram; uniforms: Uniforms | null }>();
  const programOf = ({ material, relief, film }: Finish) => {
    const key = `${material}/${relief}${film ? "/film" : ""}`;
    let entry = programs.get(key);
    if (!entry) {
      const program = gl.createProgram();
      gl.attachShader(program, vertex);
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource(material, relief, film)));
      ATTRIBUTES.forEach(([name], at) => gl.bindAttribLocation(program, at, name));
      gl.linkProgram(program);
      programs.set(key, (entry = { program, uniforms: null }));
    }
    return entry;
  };
  const ready = (finish: Finish) => {
    if (gl.isContextLost()) return false;
    const entry = programOf(finish);
    if (entry.uniforms) return true;
    const { program } = entry;
    // dotaz na výsledek by na rozdělaný překlad počkal, proto až když je hotový
    if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getAttachedShaders(program)?.map((s) => gl.getShaderInfoLog(s)).join("\n");
      throw new Error(`shader karty: ${gl.getProgramInfoLog(program)} ${log}`);
    }
    const uniforms: Uniforms = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const { name } = gl.getActiveUniform(program, i)!;
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    gl.useProgram(program);
    ["uCard", "uMap", "uStamp", "uNoise"].forEach((name, unit) => gl.uniform1i(uniforms[name] ?? null, unit));
    entry.uniforms = uniforms;
    return true;
  };

  const texture = (repeat: boolean, mipmaps: boolean) => {
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  };
  const create = (unit = 4) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    return t;
  };

  // náhodná čísla: pevné semínko, takže fólie je na všech zařízeních stejná
  const noise = create(3);
  let seed = 7;
  const random = new Uint8Array(256 * 256 * 4).map(() => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed >>> 24;
  });
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, random);
  texture(true, false);

  /** Obrázek v sRGB: grafická karta ho při čtení sama převede do lineárního světla. */
  const uploadPicture = (image: TexImageSource) => {
    const t = create();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    texture(false, true);
    if (anisotropy) gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return t;
  };

  return {
    ready,
    uploadPicture,
    upload(image, width, height, map) {
      const picture = uploadPicture(image);
      const m = create();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, MAP_W, MAP_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, map);
      texture(false, false);
      return { image: picture, map: m, ratio: width / height };
    },
    free: (t) => gl.deleteTexture(t),
    draw({ card, finish, layout, stamp, rx, ry, body, lamps }) {
      if (!ready(finish)) return;
      const { program, uniforms } = programOf(finish);
      const u = uniforms!;
      gl.useProgram(program);
      const { width, height } = gl.canvas;
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      [card.image, card.map, stamp, noise].forEach((t, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t);
      });

      const r = rotation(rx, ry);
      const sx = 1 / (HALF_W * (body ? 1 + 2 * BODY_MARGIN.x : 1));
      const sy = 1 / (HALF_H * (body ? 1 + 2 * BODY_MARGIN.y : 1));
      // perspektiva: w = 1 − z / vzdálenost oka; hloubka se nepoužívá, těleso je konvexní
      const mvp = body
        ? [r[0] * sx, r[3] * sy, 0, -r[6] / EYE, r[1] * sx, r[4] * sy, 0, -r[7] / EYE, r[2] * sx, r[5] * sy, 0, -r[8] / EYE, 0, 0, 0, 1]
        : [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
      gl.uniformMatrix4fv(u.uMvp, false, mvp);
      // transpozice otočení: v GLSL jsou sloupce, takže stačí předat řádky
      gl.uniformMatrix3fv(u.uInv, false, r);
      gl.uniform1f(u.uPx, (2 / sx) / width);
      gl.uniform1f(u.uLive, liveliness(rx, ry));
      gl.uniform1f(u.uCrop, HALF_W / HALF_H / card.ratio);
      gl.uniform1i(u.uLamps, lamps);
      gl.uniform3f(u.uWhere, ...finish.where);
      gl.uniform4f(u.uWindow, ...(layout.window ?? ([2, 2, 3, 3] as const)));
      gl.uniform3f(u.uBadge, ...(layout.badge ?? ([0, 0, 0] as const)));
      gl.uniform2f(u.uTab, ...(layout.tab ?? ([0, 0] as const)));
      gl.uniform1i(u.uLogo ?? null, layout.logo ? 1 : 0);
      gl.uniform4f(u.uTune, ...finish.tune);
      gl.uniform4f(u.uA, finish.strength, finish.dim, finish.tint, finish.lift);
      gl.uniform4f(u.uB, finish.subject, finish.glitter, finish.grain, finish.golden ? 1 : 0);
      gl.uniform4f(u.uC, finish.pitch, finish.depth, finish.gloss, finish.rough);
      gl.uniform1i(u.uStamped, stamp ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, body ? all : front);
    },
  };
}
