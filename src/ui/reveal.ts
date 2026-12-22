// Odhalení vzácné karty při otevírání balíčku: měkké světlo, které vychází z karty, ne tvary
// nakreslené přes ni. Každá úroveň (tier, z ranku rarity) přidává vlastní vrstvu, takže se
// pozná i bez čtení štítku:
//   1 Double Rare, ACE SPEC, V, VMAX …     karta se nadechne: halo ve tvaru karty, pruh přes fólii
//   2 Illustration / Ultra Rare, alt art …  + krátké nabití; karta vystoupí ze světla, barevná
//                                             záře za ní, karta se jednou předvede v náklonu
//   3 Special Illustration Rare, rainbow    + okolí ztmavne, světlo se sbíhá do karty, polární
//                                             záře ve třech odstínech, nápis rarity
//   4 zlaté karty, BWR, alt art VMAX …      + dva údery světla, karta zmizí v záři a vyjde z ní,
//                                             barevné světlo přes celou scénu, padající třpyt
// Vše jsou přechody barev (žádný filtr ani mix-blend-mode) a hýbe se jen transform a opacity
// přes Web Animations, takže efekty běží mimo hlavní vlákno; po dohrání se uzly odstraní.
import { h } from "./dom";
import { EASE } from "./motion";

export type Tier = 0 | 1 | 2 | 3 | 4;

export const tierOf = (rank: number): Tier => (rank >= 9 ? 4 : rank >= 8 ? 3 : rank >= 6 ? 2 : rank >= 4 ? 1 : 0);

/** Délka nabíjení před odhalením (a zvuku napětí). Úroveň 1 při otevírání nečeká, má ji jen ukázka zvuku. */
export const CHARGE_MS: Record<Tier, number> = { 0: 0, 1: 280, 2: 520, 3: 800, 4: 1050 };
/** Jak dlouho po odhalení karta drží scénu (pak se okolí zase rozsvítí). */
const HOLD_MS: Record<Tier, number> = { 0: 0, 1: 0, 2: 900, 3: 2500, 4: 3400 };

export interface RevealTarget {
  stage: HTMLElement;
  pile: HTMLElement;
  item: HTMLElement;
  tier: Tier;
  /** Barva rarity (#rrggbb). */
  color: string;
  /** Název rarity pro nápis (od úrovně 3). */
  name: string;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** Přechod do ztracena s mnoha zastávkami: dvě by na tmavém pozadí nechaly vidět okraj. */
const FALLOFF = [[0, 100], [19, 74], [34, 54], [47, 38], [57, 28], [65, 19], [73, 12.6], [80, 7.5], [86, 4.2], [91, 2.1], [95, 0.8], [100, 0]];
export function glow(color: string, strength = 1, shape = "closest-side"): string {
  const stops = FALLOFF.map(([at, a]) => `color-mix(in srgb, ${color} ${(a * strength).toFixed(1)}%, transparent) ${at}%`);
  return `radial-gradient(${shape}, ${stops.join(", ")})`;
}

/** Barva #rrggbb jako [odstín, sytost %, světlost %]. */
function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const l = max - d / 2;
  const hue = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hue * 60, d === 0 ? 0 : (d / (1 - Math.abs(2 * l - 1))) * 100, l * 100];
}

/**
 * Odstíny záře pro barvu rarity: první je barva sama, druhý její sytější okraj. Žlutá a zlatá
 * řídne do oranžova a růžova – průhledná žlutá na tmavém pozadí je jinak špinavě olivová.
 * Bílá a stříbrná (UR, BWR) si půjčí chladný a fialový nádech.
 */
export function palette(hex: string): string[] {
  const [hue, sat, light] = toHsl(hex);
  const tone = (h: number, s: number, l: number) => `hsl(${Math.round((h + 360) % 360)} ${Math.round(s)}% ${Math.round(l)}%)`;
  if (sat < 25 || light > 92) return [hex, "hsl(215 45% 72%)", "hsl(265 45% 72%)", "hsl(190 40% 76%)"];
  if (hue > 32 && hue < 70) return [hex, tone(hue - 14, 100, 56), tone(hue - 34, 92, 60), tone(hue - 68, 82, 64)];
  return [hex, tone(hue - 10, Math.min(100, sat + 10), light - 6), tone(hue + 38, sat, light), tone(hue - 44, sat, light)];
}

/** Přehraje animaci a po ní prvek odstraní. */
function playOnce(el: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions) {
  el.animate(frames, { fill: "both", ...timing }).finished.then(
    () => el.remove(),
    () => el.remove(),
  );
}

/** Uvnitř 3D balíku musí každý posun zůstat před (nebo za) kartou. */
const depth = (z: number, rest = "") => `translateZ(${z}px) ${rest}`;

// --- Části efektů ------------------------------------------------------------------

/** Barvy halo: jádro a sytější okraj. */
const haloStyle = (color: string) => {
  const [c, c2] = palette(color);
  return `--c: ${c}; --c2: ${c2}`;
};

/** Záře ve tvaru karty za kartou: vydechne ven a zmizí. */
function breath({ item, color }: RevealTarget, scale: number, duration: number, delay = 0) {
  const el = h("div", { class: "fx-halo", style: haloStyle(color) });
  item.prepend(el);
  playOnce(
    el,
    [
      { transform: depth(-3, "scale(0.94)"), opacity: 0 },
      { transform: depth(-3, `scale(${1 + (scale - 1) * 0.35})`), opacity: 1, offset: 0.22 },
      { transform: depth(-3, `scale(${scale})`), opacity: 0 },
    ],
    { duration, delay, easing: EASE.out },
  );
}

/** Halo, které kartě zůstane, dokud je nahoře. */
function rest({ item, color, tier }: RevealTarget) {
  const el = h("div", { class: `fx-halo fx-halo--rest fx-halo--${tier}`, style: haloStyle(color) });
  item.prepend(el);
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: EASE.out });
}

/** Pruh světla přejede přes fólii (jen posun, nic se nepřekresluje). */
function sheen(item: HTMLElement, duration: number, delay: number, strength = 1) {
  const band = h("i");
  const el = h("div", { class: "fx-sheen", style: `opacity: ${strength}` }, band);
  // uvnitř karty, aby se naklánělo s ní
  item.querySelector(".pcard__inner")?.append(el);
  playOnce(band, [{ transform: "translateX(-130%) skewX(-16deg)" }, { transform: "translateX(230%) skewX(-16deg)" }], {
    duration,
    delay,
    easing: "cubic-bezier(0.45, 0, 0.3, 1)",
  });
  setTimeout(() => el.remove(), duration + delay + 50);
}

/** Jeden bod světla (velikost v px, měkký okraj). */
const mote = (color: string, size: number) =>
  h("i", { style: `width: ${size}px; height: ${size}px; margin: ${-size / 2}px; background: ${glow(`color-mix(in srgb, ${color} 45%, white)`, 1)}` });

/** Světelný prach se odpoutá od okrajů karty a vznáší se vzhůru. */
function dust({ item, color }: RevealTarget, count: number, reach: number) {
  const layer = h("div", { class: "fx-dust" });
  for (let i = 0; i < count; i++) {
    // start na obvodu karty, víc u horní hrany
    const angle = rand(-Math.PI, Math.PI);
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    const dot = mote(color, i % 4 === 0 ? rand(16, 26) : rand(6, 12));
    dot.style.left = `${50 + x * 50}%`;
    dot.style.top = `${50 + y * 50}%`;
    const dx = x * rand(0.25, 1) * reach;
    const dy = y * rand(0.15, 0.6) * reach - rand(0.4, 1.1) * reach;
    layer.append(dot);
    dot.animate(
      [
        { transform: "translate(0, 0) scale(0.4)", opacity: 0 },
        { transform: `translate(${dx * 0.45}px, ${dy * 0.35}px) scale(1)`, opacity: rand(0.6, 1), offset: 0.25 },
        { transform: `translate(${dx * 0.85 + rand(-10, 10)}px, ${dy * 0.75}px) scale(0.9)`, opacity: 0.55, offset: 0.65 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.5)`, opacity: 0 },
      ],
      { duration: rand(1300, 2300), delay: rand(0, 220), easing: "cubic-bezier(0.2, 0.6, 0.4, 1)", fill: "both" },
    );
  }
  item.append(layer);
  setTimeout(() => layer.remove(), 2600);
}

/** Při nabíjení se světlo z okolí sbíhá do karty, čím dál rychleji. */
function gather({ item, color }: RevealTarget, count: number, ms: number) {
  const layer = h("div", { class: "fx-dust" });
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rand(-0.3, 0.3);
    const dist = rand(150, 260);
    const x = Math.cos(angle) * dist;
    const y = Math.sin(angle) * dist * 1.15;
    const dot = mote(color, rand(8, 20));
    dot.style.left = dot.style.top = "50%";
    const duration = ms * rand(0.45, 0.75);
    layer.append(dot);
    dot.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(0.5)`, opacity: 0 },
        { opacity: 0.9, offset: 0.35 },
        { transform: `translate(${x * 0.25}px, ${y * 0.25}px) scale(1)`, opacity: 0 },
      ],
      { duration, delay: rand(0, ms - duration), easing: "cubic-bezier(0.5, 0, 0.8, 0.6)", fill: "both" },
    );
  }
  item.append(layer);
  setTimeout(() => layer.remove(), ms + 60);
}

/** Polární záře za kartou: velké měkké skvrny v příbuzných odstínech, pomalu se přelévají. */
function aurora({ pile, color, tier }: RevealTarget, duration: number) {
  pile.querySelector(".fx-aurora")?.remove();
  const [c, c2, c3, c4] = palette(color);
  const colors = tier === 2 ? [c, c3] : tier === 3 ? [c2, c3, c4, c] : [c2, c, c3, c4];
  const layer = h("div", { class: "fx-aurora" });
  colors.forEach((c, i) => {
    const side = i % 2 ? 1 : -1;
    const size = [0, 0, 180, 230, 260][tier] * rand(0.88, 1.08);
    const blob = h("i", { style: `width: ${size}%; background: ${glow(c, [0, 0, 0.45, 0.5, 0.58][tier])}` });
    const x = side * rand(12, 30);
    const y = rand(-24, 22);
    layer.append(blob);
    blob.animate(
      [
        { transform: `translate(-50%, -50%) scale(0.45)`, opacity: 0 },
        { transform: `translate(${-50 + x * 0.5}%, ${-50 + y * 0.5}%) scale(0.95)`, opacity: 1, offset: 0.16 },
        { transform: `translate(${-50 + x}%, ${-50 + y}%) scale(1.08) rotate(${side * 12}deg)`, opacity: 0.8, offset: 0.62 },
        { transform: `translate(${-50 + x * 1.3}%, ${-50 + y * 1.4}%) scale(1.16) rotate(${side * 20}deg)`, opacity: 0 },
      ],
      { duration, delay: i * 90, easing: "ease-out", fill: "both" },
    );
  });
  pile.prepend(layer);
  setTimeout(() => layer.remove(), duration + 400);
}

/** Barevné světlo z karty se přelije přes celou scénu (místo záblesku pomalý nádech a výdech). */
export function wash(stage: HTMLElement, color: string, strength: number, duration = 1300) {
  const el = h("div", { class: "fx-wash", style: `background: ${glow(palette(color)[1], 0.75, "circle 62vmax at 50% 42%")}` });
  stage.append(el);
  playOnce(el, [{ opacity: 0 }, { opacity: strength, offset: 0.16 }, { opacity: 0 }], { duration, easing: "ease-out" });
}

/** Třpyt padá v několika hloubkách: blízký velký a měkký, vzdálený drobný a pomalý. */
export function glitter(stage: HTMLElement, color: string, count = 26) {
  const layer = h("div", { class: "fx-glitter" });
  for (let i = 0; i < count; i++) {
    const near = i % 5 === 0;
    const dot = mote(color, near ? rand(16, 28) : rand(5, 10));
    dot.style.left = `${rand(0, 100)}%`;
    layer.append(dot);
    const sway = rand(-34, 34);
    const fall = rand(420, 680);
    const peak = near ? 0.55 : 0.95;
    dot.animate(
      [
        { transform: "translate(0, 0)", opacity: 0 },
        { transform: `translate(${sway}px, ${fall * 0.2}px)`, opacity: peak, offset: 0.2 },
        { transform: `translate(${-sway * 0.4}px, ${fall * 0.45}px)`, opacity: peak * 0.4, offset: 0.45 },
        { transform: `translate(${sway * 0.7}px, ${fall * 0.72}px)`, opacity: peak, offset: 0.72 },
        { transform: `translate(${sway}px, ${fall}px)`, opacity: 0 },
      ],
      { duration: near ? rand(2200, 2900) : rand(2900, 4000), delay: rand(0, 1100), fill: "both" },
    );
  }
  stage.append(layer);
  setTimeout(() => layer.remove(), 5200);
}

/** Nápis rarity pod kartou: písmena se rozsvítí od středu ven. V klidném režimu stojí, dokud karta nezmizí. */
export function rarityBanner({ stage, pile, name, color, tier }: RevealTarget, calm = false) {
  stage.querySelector(".rarity-banner")?.remove();
  const letters = [...name].map((ch) => h("span", { "aria-hidden": "true" }, ch === " " ? "\u00a0" : ch));
  const el = h("div", { class: `rarity-banner rarity-banner--${tier}`, style: `--c: ${color}`, role: "status", "aria-label": name }, ...letters);
  pile.append(el);
  if (calm) {
    // počítadlo pod nápisem na tu dobu zmizí
    undim(stage);
    stage.classList.add("stage--spotlight");
    const duration = HOLD_MS[tier] + 500;
    playOnce(el, [{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.92 }, { opacity: 0 }], { duration });
    dimTimers.set(stage, setTimeout(() => undim(stage), duration));
    return;
  }
  const mid = (letters.length - 1) / 2;
  letters.forEach((l, i) =>
    l.animate([{ transform: `translate(${(i - mid) * 5}px, 6px) scale(1.12)`, opacity: 0 }, { transform: "none", opacity: 1 }], {
      duration: 620,
      delay: 120 + Math.abs(i - mid) * 32,
      easing: EASE.out,
      fill: "backwards",
    }),
  );
  playOnce(el, [{ opacity: 1 }, { opacity: 1, offset: 0.86 }, { opacity: 0 }], { duration: HOLD_MS[tier] + 500 });
}

// --- Sestavy podle úrovně ------------------------------------------------------------

const DIMS = ["stage--dim-2", "stage--dim-3", "stage--dim-4", "stage--spotlight"];
const dimTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

/** Vrátí scéně běžné světlo (karta odletěla, nebo dozněla). */
export function undim(stage: HTMLElement) {
  clearTimeout(dimTimers.get(stage));
  stage.classList.remove(...DIMS);
}

function dim(stage: HTMLElement, tier: Tier, color: string) {
  undim(stage);
  stage.style.setProperty("--sc", color);
  stage.classList.add(`stage--dim-${tier}`);
  if (tier >= 3) stage.classList.add("stage--spotlight");
}

/** Závoj světla na vzácné kartě: karta pod ním jen prosvítá, dokud se neodhalí. */
export const veil = (color: string, tier: Tier) => h("div", { class: `fx-veil fx-veil--${tier}`, style: haloStyle(color) }, h("i"), h("b"));

/**
 * Nabíjení (od úrovně 2): světlo se stahuje do karty a karta se pomalu blíží. Vrátí funkci,
 * která ho ukončí – buď doběhlo, nebo ho hráč klepnutím přeskočil.
 */
export function charge(target: RevealTarget): () => void {
  const { stage, item, color, tier } = target;
  const ms = CHARGE_MS[tier];
  dim(stage, tier, color);
  gather(target, [0, 0, 10, 20, 28][tier], ms);
  const halo = h("div", { class: "fx-halo", style: haloStyle(color) });
  item.prepend(halo);
  // úroveň 4 bije: dva údery světla, druhý silnější
  halo.animate(
    tier >= 4
      ? [
          { transform: depth(-3, "scale(1.2)"), opacity: 0 },
          { transform: depth(-3, "scale(1.02)"), opacity: 0.7, offset: 0.26 },
          { transform: depth(-3, "scale(1.1)"), opacity: 0.25, offset: 0.48 },
          { transform: depth(-3, "scale(1)"), opacity: 1, offset: 0.76 },
          { transform: depth(-3, "scale(0.97)"), opacity: 0.8 },
        ]
      : [
          { transform: depth(-3, "scale(1.25)"), opacity: 0 },
          { transform: depth(-3, "scale(0.98)"), opacity: 1 },
        ],
    { duration: ms, easing: "ease-in-out", fill: "both" },
  );
  // závoj se od středu rozžhaví, u úrovně 4 ve dvou úderech
  item.querySelector(".fx-veil b")?.animate(
    tier >= 4
      ? [{ opacity: 0 }, { opacity: 0.7, offset: 0.26 }, { opacity: 0.2, offset: 0.48 }, { opacity: 1, offset: 0.8 }, { opacity: 1 }]
      : [{ opacity: 0 }, { opacity: 1 }],
    { duration: ms, easing: "ease-in-out", fill: "both" },
  );
  item.querySelector<HTMLElement>(".flip__front")?.animate([{ transform: "none" }, { transform: `scale(${[1, 1, 1.02, 1.045, 1.07][tier]})` }], {
    duration: ms,
    easing: "cubic-bezier(0.5, 0, 0.6, 1)",
    fill: "both",
  });
  return () => playOnce(halo, [{ opacity: 0 }], { duration: 260 });
}

/** Karta po odhalení vystoupí k divákovi a dosedne; naváže tam, kde ji nechalo nabíjení. */
function present(item: HTMLElement, peak: number, duration: number) {
  const face = item.querySelector<HTMLElement>(".flip__front");
  if (!face) return;
  const charged = face.getAnimations();
  const from = getComputedStyle(face).transform;
  const anim = face.animate(
    [
      { transform: from, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" },
      { transform: `translateY(-${((peak - 1) * 90).toFixed(1)}px) scale(${peak})`, offset: 0.24, easing: "cubic-bezier(0.45, 0, 0.25, 1)" },
      { transform: "none" },
    ],
    { duration },
  );
  charged.forEach((a) => a !== anim && a.cancel());
}

/** Závoj zmizí: světlo se z karty zvedne nahoru, u úrovně 4 se v něm karta zjeví. */
function unveil(item: HTMLElement, tier: Tier) {
  const el = item.querySelector<HTMLElement>(".fx-veil");
  if (!el) return;
  const opacity = getComputedStyle(el).opacity;
  if (tier >= 4) {
    playOnce(el, [{ opacity, transform: "none" }, { opacity: 0.96, offset: 0.12 }, { opacity: 0.3, offset: 0.5 }, { opacity: 0 }], { duration: 1050, easing: "ease-out" });
    return;
  }
  const duration = tier === 3 ? 820 : 620;
  playOnce(el, [{ opacity }, { opacity, offset: 0.5 }, { opacity: 0 }], { duration });
  for (const part of el.children)
    part.animate([{ transform: "none" }, { transform: "translateY(-64%)" }], { duration, easing: "cubic-bezier(0.45, 0, 0.3, 1)", fill: "forwards" });
}

/** Odhalení: karta je nahoře a ukáže se naplno. */
export function burst(target: RevealTarget) {
  const { stage, item, color, tier } = target;
  item.classList.add("is-revealed");
  if (tier === 1) {
    rest(target);
    breath(target, 1.22, 900);
    present(item, 1.03, 700);
    sheen(item, 850, 80);
    dust(target, 9, 70);
    return;
  }
  dim(stage, tier, color);
  dimTimers.set(stage, setTimeout(() => undim(stage), HOLD_MS[tier]));
  unveil(item, tier);
  rest(target);
  if (tier === 2) {
    aurora(target, 2100);
    breath(target, 1.35, 1100);
    present(item, 1.05, 1000);
    dust(target, 16, 100);
  } else if (tier === 3) {
    aurora(target, 3300);
    breath(target, 1.45, 1300);
    breath(target, 1.55, 1700, 180);
    present(item, 1.075, 1700);
    dust(target, 24, 140);
    wash(stage, color, 0.22);
    rarityBanner(target);
  } else {
    aurora(target, 4300);
    breath(target, 1.45, 1500);
    breath(target, 1.7, 2100, 280);
    present(item, 1.11, 2300);
    dust(target, 24, 170);
    wash(stage, color, 0.7, 1700);
    glitter(stage, color);
    rarityBanner(target);
    sheen(item, 1300, 1500);
  }
}

/** Klidná varianta (prefers-reduced-motion): jen se rozsvítí halo a u vzácnějších nápis. */
export function calmReveal(target: RevealTarget) {
  target.item.classList.add("is-revealed");
  target.item.querySelector(".fx-veil")?.remove();
  rest(target);
  if (target.tier >= 3) rarityBanner(target, true);
}

/** Lesklá, ale běžná karta (holo, reverse): při příchodu nahoru jí jen jemně přejede světlo po fólii. */
export const glint = (item: HTMLElement) => sheen(item, 620, 60, 0.55);

/** Odletěla karta, které efekty patřily: co ještě běží, se uklidí. */
export function clearReveal(stage: HTMLElement) {
  undim(stage);
  stage.querySelectorAll<HTMLElement>(".rarity-banner, .fx-aurora").forEach((el) =>
    playOnce(el, [{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 220 }),
  );
}
