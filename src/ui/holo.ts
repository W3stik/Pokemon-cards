// Karta s holo efektem: lesk a odlesk se pohybují podle kurzoru, prstu
// nebo náklonu telefonu (gyroskop).
import { cardNumber } from "../data";
import { rarityInfo } from "../odds";
import type { Card, Variant } from "../types";
import { h, prefersReducedMotion } from "./dom";
import { drawFoil, type FoilView } from "./foil/stage";
import { follow } from "./motion";

/** Naklonění prvku: poloha odlesku 0–1 (střed 0,5) a síla 0–1; `t*` je cíl, ke kterému dojíždí. */
interface TiltState {
  x: number;
  y: number;
  o: number;
  tx: number;
  ty: number;
  to: number;
  /** Prst nebo kurzor je na prvku: gyroskop počká. */
  held: boolean;
  gyro: boolean;
  /** Karta se sama předvede: natočí se ze strany na stranu, aby se fólie rozehrála. */
  show: { start: number; ms: number; amp: number } | null;
}

export interface TiltControl {
  /** Nakloní prvek k bodu (0–1); null ho vrátí do klidu. */
  aim(at: { x: number; y: number } | null): void;
  /** Předvede kartu: jedno plynulé natočení ze strany na stranu a zpět do klidu. */
  show(ms: number, amp: number): void;
  /** Vypne naklánění a prvek plynule srovná. */
  off(): void;
}

const states = new WeakMap<HTMLElement, TiltState>();
/** Karty, které místo CSS lesku kreslí WebGL. */
const foils = new WeakMap<HTMLElement, FoilView>();
// Slabé odkazy: karta odstraněná ze stránky se uvolní z paměti, i když
// gyroskop nikdy nepošle událost (na počítači), která by seznam pročistila.
const tilted = new Set<WeakRef<HTMLElement>>();
let gyroListening = false;

function apply(el: HTMLElement, { x, y, o }: TiltState) {
  foils.get(el)?.pose((0.5 - y) * 22, (x - 0.5) * 26);
  el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
  el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
  el.style.setProperty("--rx", `${((0.5 - y) * 22).toFixed(2)}deg`);
  el.style.setProperty("--ry", `${((x - 0.5) * 26).toFixed(2)}deg`);
  el.style.setProperty("--pos", `${(x * 100).toFixed(1)}% ${(y * 100).toFixed(1)}%`);
  el.style.setProperty("--o", o.toFixed(2));
  el.style.setProperty("--hyp", Math.min(1, Math.hypot(x - 0.5, y - 0.5) * 2).toFixed(2));
}

// Náklon dojíždí k cíli plynule v jedné společné smyčce, která běží, jen dokud se něco
// hýbe. Najetí kurzorem ani první hodnota gyroskopu tak kartou necuknou.
const moving = new Set<HTMLElement>();
let lastTick = 0;

function tick(now: number) {
  const dt = Math.min(50, now - lastTick);
  lastTick = now;
  const k = follow(dt, 80);
  for (const el of moving) {
    const s = states.get(el);
    if (!s || !el.isConnected) {
      moving.delete(el);
      continue;
    }
    if (s.show) {
      const p = (now - s.show.start) / s.show.ms;
      if (p >= 1) {
        s.show = null;
        s.tx = s.ty = 0.5;
        s.to = 0;
      } else {
        // doleva, doprava a zpět; na začátku i na konci v klidu
        const swing = Math.sin(p * Math.PI * 2) * Math.sin(p * Math.PI);
        s.tx = 0.5 - s.show.amp * swing;
        s.ty = 0.5 - s.show.amp * 0.35 * Math.sin(p * Math.PI);
        s.to = 0.7 * Math.min(1, 3 * Math.sin(p * Math.PI));
      }
    }
    s.x += (s.tx - s.x) * k;
    s.y += (s.ty - s.y) * k;
    s.o += (s.to - s.o) * k;
    const settled = !s.show && Math.abs(s.tx - s.x) < 0.002 && Math.abs(s.ty - s.y) < 0.002 && Math.abs(s.to - s.o) < 0.01;
    if (settled) {
      s.x = s.tx;
      s.y = s.ty;
      s.o = s.to;
      moving.delete(el);
    }
    apply(el, s);
    // v klidu nesmí být karta 3D vrstva (viz .pcard.is-tilting v card.css)
    el.classList.toggle("is-tilting", !settled || s.o > 0);
  }
  if (moving.size) requestAnimationFrame(tick);
}

function wake(el: HTMLElement) {
  if (moving.size === 0) {
    lastTick = performance.now();
    requestAnimationFrame(tick);
  }
  moving.add(el);
}

function aim(el: HTMLElement, x: number, y: number, o: number) {
  const s = states.get(el);
  if (!s || (s.tx === x && s.ty === y && s.to === o)) return;
  s.tx = x;
  s.ty = y;
  s.to = o;
  wake(el);
}

// Gyroskop posílá desítky drobně rozkmitaných hodnot za sekundu: nepatrné změny se
// přeskočí (jinak by se karty chvěly a pořád překreslovaly), větší vyhladí smyčka výš.
let gx = 0.5;
let gy = 0.5;

function onOrientation(e: DeviceOrientationEvent) {
  if (e.beta === null || e.gamma === null || prefersReducedMotion()) return;
  // Telefon držený v ruce mívá beta kolem 40°, proto střed posuneme.
  const x = Math.min(1, Math.max(0, 0.5 + e.gamma / 50));
  const y = Math.min(1, Math.max(0, 0.5 + (e.beta - 40) / 50));
  if (Math.abs(x - gx) < 0.006 && Math.abs(y - gy) < 0.006) return;
  gx = x;
  gy = y;
  for (const ref of tilted) {
    const el = ref.deref();
    if (!el) {
      tilted.delete(ref);
      continue;
    }
    const s = states.get(el);
    if (!el.isConnected || !s?.gyro || s.held || s.show) continue;
    aim(el, gx, gy, 1);
  }
}

function listenGyro() {
  if (gyroListening || !("DeviceOrientationEvent" in window)) return;
  gyroListening = true;
  window.addEventListener("deviceorientation", onOrientation);
}

/**
 * Zapne naklápění a pohyb lesku pro danou kartu. Bez gyroskopu jen podle
 * kurzoru (vhodné pro mřížky se stovkami karet). `enabled` může náklon dočasně zakázat.
 */
export function enableTilt(
  el: HTMLElement,
  { gyro = true, enabled = () => true }: { gyro?: boolean; enabled?: () => boolean } = {},
): TiltControl {
  const s: TiltState = { x: 0.5, y: 0.5, o: 0, tx: 0.5, ty: 0.5, to: 0, held: false, gyro, show: null };
  states.set(el, s);
  apply(el, s);
  if (gyro) {
    for (const ref of tilted) if (!ref.deref()) tilted.delete(ref);
    tilted.add(new WeakRef(el));
    listenGyro();
  }
  const listeners = new AbortController();
  const rest = () => {
    s.held = false;
    aim(el, 0.5, 0.5, 0);
  };
  el.addEventListener(
    "pointermove",
    (e) => {
      if (s.show) return;
      if (!enabled()) return rest();
      const r = el.getBoundingClientRect();
      s.held = true;
      aim(el, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, 1);
    },
    { signal: listeners.signal },
  );
  el.addEventListener("pointerleave", () => !s.show && rest(), { signal: listeners.signal });
  return {
    aim(at) {
      s.show = null;
      if (!at) return rest();
      s.held = true;
      aim(el, at.x, at.y, 1);
    },
    show(ms, amp) {
      s.show = { start: performance.now(), ms, amp };
      wake(el);
    },
    off() {
      listeners.abort();
      s.gyro = false;
      s.show = null;
      rest();
    },
  };
}

/**
 * Velké kartě z cardEl zapne skutečnou fólii. Plátno je pro celou aplikaci jen jedno: dostane ho
 * karta, která si o něj řekla naposledy, a z ostatních zmizí samo.
 */
export function enableFoil(el: HTMLElement, card: Card, variant: Variant) {
  const inner = el.querySelector<HTMLElement>(".pcard__inner");
  if (!inner || foils.has(el)) return;
  const foil = drawFoil(inner, card, variant, { body: false, after: inner.querySelector(".pcard__glare") });
  if (foil) foils.set(el, foil);
}

export interface CardElOptions {
  large?: boolean;
  tilt?: boolean;
  /** Naklánět i podle náklonu telefonu (výchozí ano). */
  gyro?: boolean;
  missing?: boolean;
}

/** Po jak dlouhé době se nestažený obrázek zkusí znovu (ms). */
const RETRY_MS = [600, 1800, 4000, 8000, 15000, 30000];

/**
 * Obrázek karty, který se nestáhl, zkouší znovu; dokud chybí, je na kartě její číslo a jméno
 * (`.pcard__inner.is-waiting`). Bez toho zůstala po jediném výpadku sítě tmavá napořád.
 */
function keepLoading(img: HTMLImageElement, inner: HTMLElement) {
  let tries = 0;
  inner.classList.add("is-waiting");
  img.addEventListener("load", () => {
    inner.classList.remove("is-waiting");
    img.classList.remove("is-broken");
  });
  img.addEventListener("error", () => {
    img.classList.add("is-broken");
    const again = () => {
      clearTimeout(timer);
      window.removeEventListener("online", again);
      img.src = img.src;
    };
    // po vyčerpání pokusů už jen čeká, až se zařízení připojí
    const timer = tries < RETRY_MS.length ? setTimeout(again, RETRY_MS[tries]) : undefined;
    tries++;
    window.addEventListener("online", again);
  });
}

/** Obrázek karty s vrstvami pro lesk podle rarity a provedení. */
export function cardEl(card: Card, variant: Variant, opts: CardElOptions = {}): HTMLElement {
  const info = rarityInfo(card.rarity);
  // Reverse holo se leskne i u běžných karet, normální Common/Uncommon ne.
  const shine = variant !== "normal" && info.shine === "none" ? "holo" : info.shine;
  const img = h("img", {
    class: "pcard__img",
    alt: `${card.name} (${card.rarity})`,
    loading: opts.large ? "eager" : "lazy",
    decoding: "async",
    draggable: "false",
  });
  const inner = h(
    "div",
    { class: "pcard__inner", dataset: { number: cardNumber(card), name: card.name } },
    img,
    h("div", { class: "pcard__shine" }),
    h("div", { class: "pcard__glare" }),
  );
  keepLoading(img, inner);
  img.src = opts.large ? card.imgLarge : card.img;
  const el = h(
    "div",
    {
      class: `pcard shine-${shine} variant-${variant}${opts.missing ? " pcard--missing" : ""}`,
      style: `--rc: ${info.color}`,
    },
    inner,
  );
  if (opts.tilt) enableTilt(el, { gyro: opts.gyro });
  return el;
}

/** Oficiální rub karty Pokémon TCG (načítá se z tcg.pokemon.com). */
export const CARD_BACK_URL = "https://tcg.pokemon.com/assets/img/global/tcg-card-back-2x.jpg";

/** Rub karty: oficiální obrázek, a když se nenačte, vlastní náhradní design. */
export function cardBack(): HTMLElement {
  const back = h("div", { class: "pback pback--photo" });
  const img = h("img", { class: "pback__img", src: CARD_BACK_URL, alt: "", draggable: "false" });
  img.addEventListener("error", () => {
    img.remove();
    back.classList.remove("pback--photo");
    back.append(h("div", { class: "pback__ring" }), h("div", { class: "pback__label" }, "BOOSTER LAB"));
  });
  back.append(img);
  return back;
}

/** Načte obrázky dopředu, aby se při odhalování neobjevovaly postupně. Výpadek zkusí třikrát znovu. */
export function preload(urls: string[]): Promise<void> {
  return Promise.all(
    urls.map(
      (src) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          let tries = 0;
          // i dekódované: karta se pak objeví celá, ne po částech
          img.onload = () => void img.decode().then(resolve, resolve);
          img.onerror = () => {
            if (tries === 3) return resolve();
            setTimeout(() => (img.src = src), RETRY_MS[tries++]);
          };
          img.src = src;
        }),
    ),
  ).then(() => undefined);
}
