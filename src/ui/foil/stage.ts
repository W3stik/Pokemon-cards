// Jediné plátno a jediný WebGL kontext pro všechny velké karty. Kreslí se vždy jen karta
// nahoře (detail, celá obrazovka nad ním, vzácná karta na balíku); ostatní zůstávají obyčejné
// prvky s CSS leskem, stejně jako když WebGL chybí, obrázek nejde přečíst nebo se ještě načítá.
// Kreslí se, jen když se změní natočení, a chvíli po zavření poslední karty se vše uvolní.
import type { Card, Variant } from "../../types";
import { prefersReducedMotion } from "../dom";
import { analysis, MAP_H, MAP_W } from "./analyse";
import { finishOf, layoutOf, type Finish } from "./finish";
import { drawStamp } from "./pattern";
import { BODY_MARGIN, type CardTexture, createRenderer, type Renderer } from "./renderer";

export interface FoilView {
  /** Natočí kartu (stupně jako v CSS) a rovnou ji překreslí; volá se nejvýš jednou za snímek. */
  pose(rx: number, ry: number): void;
  /** Karta plátno už nepotřebuje. */
  release(): void;
}

export interface FoilOptions {
  /** Karta jako těleso s hranou (plátno přesahuje prvek), nebo jen plochý líc, který natáčí CSS. */
  body: boolean;
  /** Prvek, za který se plátno vloží; jinak přijde na konec. */
  after?: Element | null;
}

interface View extends FoilOptions {
  host: HTMLElement;
  card: Card;
  finish: Finish;
  rx: number;
  ry: number;
  picture: Picture | null;
  /** Rozbor obrázku; velký i malý mají společný. */
  map: Promise<Uint8Array<ArrayBuffer> | null> | null;
  seen: boolean;
  born: number;
}

interface Picture {
  texture: CardTexture;
  map: Uint8Array<ArrayBuffer>;
  large: boolean;
}

/** Kolik karet zůstává v grafické paměti: sousední čísla v detailu a karta pod celou obrazovkou. */
const KEPT = 4;
/** Strop bodů plátna; větší by na telefonu jen hřálo. */
const MAX_PIXELS = 1_700_000;
/** Za jak dlouho po poslední kartě se kontext uvolní. */
const IDLE_MS = 20_000;
/** Jak dlouho počká malý obrázek na velký, než se karta ukáže s malým. */
const LARGE_WAIT = 220;

/** Stupně kvality: podíl rozlišení a počet světel. Přepíná je naměřená plynulost. */
const LEVELS = [
  { scale: 1, lamps: 2 },
  { scale: 0.78, lamps: 2 },
  { scale: 0.6, lamps: 1 },
] as const;

/**
 * Další stupeň podle průměrné doby snímku (`before` = doba na předchozím stupni): null = i nejnižší je na zařízení moc, karta se vrátí
 * k CSS. Při 60 Hz trvá snímek 16,7 ms, takže 24 ms znamená, že se jich třetina ztrácí.
 */
export function nextLevel(level: number, frameMs: number, before = Infinity): number | null {
  // menší plátno nepomohlo: brzdí procesor, ne kreslení, takže se ostrost vrátí
  if (level > 0 && frameMs > 0.85 * before && frameMs < 70) return level - 1;
  if (level === LEVELS.length - 1) return frameMs > 70 ? null : level;
  return frameMs > 24 ? level + 1 : level;
}

/** Rozměr plátna v bodech pro kartu širokou `width` CSS bodů. */
export function canvasSize(width: number, body: boolean, dpr: number, scale: number): { width: number; height: number } {
  const w = width * (body ? 1 + 2 * BODY_MARGIN.x : 1);
  const h = ((width * 88) / 63) * (body ? 1 + 2 * BODY_MARGIN.y : 1);
  const k = Math.min(Math.min(dpr, 2.5), Math.sqrt(MAX_PIXELS / (w * h))) * scale;
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

let canvas: HTMLCanvasElement | null = null;
let renderer: Renderer | null = null;
/** Zařízení WebGL neumí nebo na něj nestačí: do konce návštěvy se to nezkouší znovu. */
let refused = false;
let level = 0;
const views: View[] = [];
const pictures = new Map<string, Picture>();
const stamps = new Map<string, WebGLTexture>();
/** Karta, u které je plátno právě vidět. */
let shown: View | null = null;
/** Čeká se na překlad shaderu. */
let compiling = false;
let watch = 0;
let idle = 0;
let sizes: ResizeObserver | null = null;

/** Plynulost: doba posledních snímků, které šly těsně za sebou. */
let lastDraw = 0;
let frames = 0;
let spent = 0;
/** Doba snímku před posledním ubráním kvality; `settled` = další ubírání by nepomohlo. */
let before = Infinity;
let settled = false;

function setup(): boolean {
  if (renderer) return true;
  if (refused) return false;
  canvas = document.createElement("canvas");
  canvas.className = "foil";
  canvas.setAttribute("aria-hidden", "true");
  const made = canvas;
  const gl = made.getContext("webgl2", { alpha: true, antialias: true, depth: false });
  if (!gl) {
    refused = true;
    canvas = null;
    return false;
  }
  made.addEventListener("webglcontextlost", (e) => {
    if (canvas !== made) return;
    // bez preventDefault by se kontext už nikdy neobnovil
    e.preventDefault();
    forget();
    renderer = null;
  });
  made.addEventListener("webglcontextrestored", () => {
    if (canvas !== made) return;
    try {
      renderer = createRenderer(gl);
      for (const view of views) void load(view);
    } catch {
      giveUp();
    }
  });
  try {
    renderer = createRenderer(gl);
  } catch {
    giveUp();
    return false;
  }
  return true;
}

/** Textury zanikly s kontextem; karty se vrátí k CSS, dokud se nenahrají znovu. */
function forget() {
  hide();
  pictures.clear();
  stamps.clear();
  for (const view of views) view.picture = null;
}

function giveUp() {
  refused = true;
  dispose();
}

/** Uvolní kontext i s texturami. */
function dispose() {
  forget();
  clearInterval(watch);
  watch = 0;
  const gl = canvas?.getContext("webgl2");
  canvas = null;
  renderer = null;
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
}

function hide() {
  if (shown) {
    shown.host.classList.remove("is-foil");
    sizes?.unobserve(shown.host);
  }
  shown = null;
  canvas?.remove();
}

function fit(view: View) {
  const size = canvasSize(view.host.clientWidth, view.body, devicePixelRatio || 1, LEVELS[level].scale);
  if (canvas!.width !== size.width || canvas!.height !== size.height) Object.assign(canvas!, size);
}

/** Nakreslí kartu, které plátno patří; když ho ještě nemá, přestěhuje ho k ní. */
function draw() {
  const view = views[views.length - 1];
  if (!view || !renderer || !canvas) return;
  if (view !== shown) {
    if (!view.picture || !view.host.isConnected || !view.host.clientWidth) return;
    if (!renderer.ready(view.finish)) {
      if (!compiling) requestAnimationFrame(() => {
        compiling = false;
        draw();
      });
      compiling = true;
      return;
    }
    hide();
    shown = view;
    fit(view);
    canvas.className = `foil foil--${view.body ? "body" : "flat"}`;
    if (view.after) view.after.after(canvas);
    else view.host.append(canvas);
    frames = 0;
    paint(view);
    sizes ??= new ResizeObserver(() => {
      if (!shown || !canvas) return;
      fit(shown);
      paint(shown);
    });
    sizes.observe(view.host);
    // CSS vrstvy zmizí, až je kreslená karta celá přes ně
    const done = () => shown === view && view.host.classList.add("is-foil");
    if (prefersReducedMotion()) done();
    else canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" }).finished.then(done, done);
    return;
  }
  paint(view);
  measure();
}

function paint(view: View) {
  if (!view.picture || !renderer) return;
  const { card, finish, rx, ry, body } = view;
  renderer.draw({
    card: view.picture.texture,
    finish,
    layout: layoutOf(card),
    stamp: stampOf(view),
    rx,
    ry,
    body,
    lamps: LEVELS[level].lamps,
  });
}

/** Když se nestíhá, ubere rozlišení a pak světlo; když nestačí ani to, nechá karty na CSS. */
function measure() {
  const now = performance.now();
  const gap = now - lastDraw;
  lastDraw = now;
  if (gap > 250) {
    // pauza, ne pomalý snímek
    frames = spent = 0;
    return;
  }
  spent += gap;
  if (++frames < 24) return;
  const average = spent / frames;
  const next = nextLevel(level, average, before);
  frames = spent = 0;
  if (next === null) return giveUp();
  if (settled || next === level) {
    before = Infinity;
    return;
  }
  settled = next < level;
  before = settled ? Infinity : average;
  level = next;
  if (shown) {
    fit(shown);
    paint(shown);
  }
}

function stampOf({ finish, card }: View): WebGLTexture | null {
  if (!finish.stamp) return null;
  const key = `${finish.stamp}/${card.types[0] ?? ""}`;
  let texture = stamps.get(key);
  if (!texture) {
    if (stamps.size >= KEPT) {
      const [oldest, old] = stamps.entries().next().value!;
      renderer!.free(old);
      stamps.delete(oldest);
    }
    stamps.set(key, (texture = renderer!.uploadPicture(drawStamp(finish.stamp, card.types[0]))));
  }
  return texture;
}

/** Obrázek s právem číst body; dekóduje se mimo hlavní vlákno. */
async function read(url: string): Promise<ImageBitmap | HTMLImageElement> {
  const get = (cache: RequestCache) => fetch(url, { mode: "cors", credentials: "omit", cache });
  // v mezipaměti prohlížeče může být kopie bez CORS (viz public/sw.js), čerstvá projde
  const res = await get("default").catch(() => get("reload"));
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const blob = await res.blob();
  try {
    return await createImageBitmap(blob);
  } catch {
    // SVG a starší prohlížeče
    const img = new Image();
    const local = URL.createObjectURL(blob);
    try {
      img.src = local;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(local);
    }
  }
}

let sampler: CanvasRenderingContext2D | null = null;

/** Pauza na snímek, ať se dlouhá příprava neprojeví škubnutím. */
const breathe = () => new Promise((resolve) => setTimeout(resolve, 12));

/** Rozbor obrázku po krocích; null, když o něj mezitím nikdo nestojí. */
async function mapOf(image: CanvasImageSource, card: Card, wanted: () => boolean) {
  if (!sampler) {
    const small = document.createElement("canvas");
    small.width = MAP_W;
    small.height = MAP_H;
    sampler = small.getContext("2d", { willReadFrequently: true });
  }
  sampler!.clearRect(0, 0, MAP_W, MAP_H);
  sampler!.drawImage(image, 0, 0, MAP_W, MAP_H);
  const steps = analysis(sampler!.getImageData(0, 0, MAP_W, MAP_H).data, layoutOf(card));
  for (;;) {
    await breathe();
    if (!wanted()) return null;
    const { done, value } = steps.next();
    if (done) return value;
  }
}

/** Nahraje obrázek karty do grafické karty (nebo vymění malý za velký). */
function keep(card: Card, image: ImageBitmap | HTMLImageElement, map: Uint8Array<ArrayBuffer>, large: boolean) {
  if (!renderer) return;
  const old = pictures.get(card.id);
  if (old && (old.large || !large)) return;
  const width = "naturalWidth" in image ? image.naturalWidth : image.width;
  const height = "naturalHeight" in image ? image.naturalHeight : image.height;
  const picture: Picture = { texture: renderer.upload(image, width, height, map), map, large };
  if (old) drop(old);
  pictures.delete(card.id);
  pictures.set(card.id, picture);
  for (const [id, { texture }] of pictures) {
    if (pictures.size <= KEPT) break;
    if (views.some((v) => v.card.id === id)) continue;
    renderer.free(texture.image);
    renderer.free(texture.map);
    pictures.delete(id);
  }
  for (const view of views) if (view.card.id === card.id) view.picture = picture;
}

function drop({ texture }: Picture) {
  renderer?.free(texture.image);
  renderer?.free(texture.map);
}

async function load(view: View) {
  const { card } = view;
  renderer?.ready(view.finish);
  view.picture = pictures.get(card.id) ?? null;
  if (view.picture) {
    // znovu použitá karta je nejčerstvější
    pictures.delete(card.id);
    pictures.set(card.id, view.picture);
    draw();
  }
  if (view.picture?.large) return;
  const wanted = () => views.includes(view);
  const put = async (image: ImageBitmap | HTMLImageElement, large: boolean) => {
    view.map ??= pictures.has(card.id) ? Promise.resolve(pictures.get(card.id)!.map) : mapOf(image, card, wanted);
    const map = await view.map;
    if (view.finish.stamp && renderer && wanted()) {
      stampOf(view);
      await breathe();
    }
    if (map && wanted()) {
      keep(card, image, map, large);
      draw();
    }
    if ("close" in image) image.close();
  };
  let done = false;
  const large = read(card.imgLarge).then((image) => {
    done = true;
    return put(image, true);
  });
  const small = view.picture
    ? Promise.resolve()
    : read(card.img).then(async (image) => {
        // velký bývá hned za ním a karta by zbytečně zaostřovala
        await Promise.race([large.catch(() => undefined), new Promise((r) => setTimeout(r, LARGE_WAIT))]);
        if (!done) await put(image, false);
        else if ("close" in image) image.close();
      });
  // když nejde přečíst ani jeden, karta zůstane na CSS
  await Promise.allSettled([small, large]);
}

/** Karty odstraněné ze stránky plátno pustí samy; nikdo kvůli tomu nemusí nic volat. */
function sweep() {
  for (const view of [...views]) {
    if (view.host.isConnected) view.seen = true;
    else if (view.seen || performance.now() - view.born > 5000) release(view);
  }
}

function release(view: View) {
  const at = views.indexOf(view);
  if (at < 0) return;
  views.splice(at, 1);
  if (shown === view) hide();
  if (views.length) {
    draw();
    return;
  }
  clearInterval(watch);
  watch = 0;
  idle = window.setTimeout(dispose, IDLE_MS);
}

/**
 * Nechá kartu v `host` kreslit přes WebGL; vrátí null, když to zařízení neumí. Dokud není obrázek
 * připravený, zůstává vidět prvek pod plátnem; pak dostane `host` třídu `is-foil`.
 */
export function drawFoil(host: HTMLElement, card: Card, variant: Variant, options: FoilOptions): FoilView | null {
  clearTimeout(idle);
  if (!setup()) return null;
  sweep();
  const view: View = {
    ...options,
    host,
    card,
    finish: finishOf(card, variant),
    rx: 0,
    ry: 0,
    picture: null,
    map: null,
    seen: false,
    born: performance.now(),
  };
  views.push(view);
  watch ||= window.setInterval(sweep, 1000);
  void load(view);
  return {
    pose(rx, ry) {
      const same = Math.abs(rx - view.rx) < 0.02 && Math.abs(ry - view.ry) < 0.02;
      if (same && shown === view) return;
      view.rx = rx;
      view.ry = ry;
      if (views[views.length - 1] === view && (!same || view.picture)) draw();
    },
    release: () => release(view),
  };
}
