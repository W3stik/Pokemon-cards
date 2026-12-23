// Značka vzácnosti jako nakreslený tvar. Skládá se ze znaku (kolik cípů, tím vzácnější)
// a případně z rámečku karty kolem něj: rámeček = obraz přes celou kartu nebo galerie.
// Plná značka = kartu máš, obrys = chybí. Barva nic neznamená, bere se z textu.
import { h } from "../dom";

type Point = [x: number, y: number];

const at = (v: number) => v.toFixed(2);
const poly = (points: Point[]) => `M${points.map(([x, y]) => `${at(x)} ${at(y)}`).join("L")}Z`;

function star(cx: number, cy: number, outer: number, inner: number, tips: number): string {
  return poly(
    Array.from({ length: tips * 2 }, (_, i): Point => {
      const a = ((i * 180) / tips - 90) * (Math.PI / 180);
      const r = i % 2 ? inner : outer;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    }),
  );
}

const circle = (cx: number, cy: number, r: number) => `M${at(cx - r)} ${at(cy)}a${at(r)} ${at(r)} 0 1 0 ${at(2 * r)} 0a${at(r)} ${at(r)} 0 1 0 ${at(-2 * r)} 0Z`;

/** Znak nakreslený do čtverce se středem [cx, cy] a poloměrem r. */
type Glyph = (cx: number, cy: number, r: number) => string;

/** Klín mířící dolů (karty V); `half` je tloušťka ramene. */
const wedge = (cx: number, top: number, w: number, depth: number, arm: number) =>
  poly([[cx - w, top], [cx - w + arm, top], [cx, top + depth - arm * 0.95], [cx + w - arm, top], [cx + w, top], [cx, top + depth + arm * 0.55]]);

const G = {
  star5: (x, y, r) => star(x, y + r * 0.07, r, r * 0.43, 5),
  star8: (x, y, r) => star(x, y, r, r * 0.46, 8),
  star12: (x, y, r) => star(x, y, r, r * 0.6, 12),
  sparkle: (x, y, r) => star(x, y, r, r * 0.3, 4),
  v: (x, y, r) => wedge(x, y - r * 0.8, r, r * 1.4, r * 0.62),
  vmax: (x, y, r) => wedge(x, y - r * 0.98, r, r * 0.8, r * 0.5) + wedge(x, y - r * 0.02, r, r * 0.8, r * 0.5),
  vstar: (x, y, r) => star(x, y - r * 0.5, r * 0.56, r * 0.25, 5) + wedge(x, y - r * 0.28, r, r * 1.0, r * 0.5),
  // zlatá karta: ražená mince s hvězdou
  coin: (x, y, r) => star(x, y, r, r * 0.82, 16) + star(x, y + r * 0.04, r * 0.56, r * 0.24, 5),
} satisfies Record<string, Glyph>;

const FRAME = "M4.5 1h15a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-18a2 2 0 0 1 2-2Z";
interface Mark {
  /** Šířka kresby; výška je vždy 24. */
  w: number;
  d: string;
}

const one = (glyph: Glyph, r = 11.5): Mark => ({ w: 24, d: glyph(12, 12, r) });
const pair = (a: Glyph, b: Glyph, ra = 11.5, rb = 11.5): Mark => ({ w: 48, d: a(12, 12, ra) + b(36, 12, rb) });
const framed = (glyph: Glyph, r = 8.2): Mark => ({ w: 24, d: FRAME + glyph(12, 12, r) });

/** Galerie: rámeček na háčku, uvnitř druh karty. */
const HUNG = "M12 0.5 15.5 4.5H20a1.5 1.5 0 0 1 1.5 1.5V22a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 22V6A1.5 1.5 0 0 1 4 4.5H8.5Z";
const hung = (glyph: Glyph, r = 6.8): Mark => ({ w: 24, d: HUNG + glyph(12, 14, r) });
const diamond: Glyph = (x, y, r) => poly([[x, y - r], [x + r * 0.9, y], [x, y + r], [x - r * 0.9, y]]);

const holo: Mark = { w: 24, d: circle(12, 12, 11) + G.star5(12, 12, 8) };
const ultra = one(G.star8);
const secret = one(G.coin);

const MARKS: Record<string, Mark> = {
  "Basic Energy": { w: 24, d: "M6.5 8.5h11a3.5 3.5 0 0 1 0 7h-11a3.5 3.5 0 0 1 0-7Z" },
  Common: { w: 24, d: circle(12, 12, 9) },
  Uncommon: one(diamond, 10.5),
  Rare: one(G.star5),
  "Rare Holo": holo,
  "Holo Rare": holo,
  "Pikachu Rare": holo,
  "Double Rare": pair(G.star5, G.star5),
  // Mega Evolution a Scarlet & Violet
  "Illustration Rare": framed(G.star5),
  "Ultra Rare": ultra,
  "Mega Attack Rare": one(G.star12),
  "Special Illustration Rare": framed(G.star8, 8.6),
  "Hyper Rare": { w: 24, d: G.star5(12, 6.2, 6) + G.star5(6, 17, 6) + G.star5(18, 17, 6) },
  "Mega Hyper Rare": pair(G.star12, G.star12),
  "Futuristic Rare": { w: 24, d: hexagon(12, 12, 11.5) + hexagon(12, 12, 7) + hexagon(12, 12, 3.6) },
  "Black White Rare": { w: 24, d: "M12 1a11 11 0 0 0 0 22ZM13.5 1.1a11 11 0 0 1 0 21.8Zm2.5 3.3v15.2a8.5 8.5 0 0 0 0-15.2Z" },
  "ACE SPEC Rare": { w: 24, d: "M12 0.5 22 4v9c0 5-4 8.5-10 10.5C6 21.5 2 18 2 13V4Z" + G.star5(12, 11.6, 6.8) },
  "Classic Collection": { w: 24, d: FRAME + "M5.5 4h13v8h-13ZM5.5 15h13v1.8h-13ZM5.5 18.8h8v1.8h-8Z" },
  "Shiny Rare": one(G.sparkle),
  "Shiny Ultra Rare": pair(G.sparkle, G.star8),
  // Sword & Shield
  "Rare Holo V": one(G.v, 10.5),
  "Rare Holo VMAX": one(G.vmax, 10.5),
  "Rare Holo VSTAR": one(G.vstar, 11.5),
  "Rare Ultra": ultra,
  "Alternate Art": framed(G.star5),
  "Alternate Art VMAX": framed(G.star8, 8.6),
  "Rare Rainbow": { w: 24, d: "M1 19a11 11 0 0 1 22 0h-3.2a7.8 7.8 0 0 0-15.6 0ZM6 19a6 6 0 0 1 12 0h-3a3 3 0 0 0-6 0Z" },
  "Rare Secret": secret,
  "Radiant Rare": { w: 24, d: circle(12, 12, 5.2) + Array.from({ length: 8 }, (_, i) => ray(i * 45)).join("") },
  "Amazing Rare": { w: 24, d: [0, 1, 2, 3, 4].map((i) => circle(12 + 7 * Math.sin(i * 1.2566), 12.4 - 7 * Math.cos(i * 1.2566), 3.9)).join("") + circle(12, 12.4, 2.4) },
  "Trainer Gallery": hung(diamond),
  "Trainer Gallery V": hung(G.v),
  "Trainer Gallery VMAX": hung(G.vmax),
  "Trainer Gallery Supporter": hung(G.star8, 7.4),
  "Trainer Gallery Gold": hung(G.coin, 7.6),
  "Galarian Gallery": hung(diamond),
  "Galarian Gallery V": hung(G.v),
  "Galarian Gallery VMAX": hung(G.vmax),
  "Galarian Gallery VSTAR": hung(G.vstar, 7.4),
  "Galarian Gallery Supporter": hung(G.star8, 7.4),
  "Galarian Gallery Gold": hung(G.coin, 7.6),
  "Shiny Vault": one(G.sparkle),
  "Shiny Vault V": pair(G.sparkle, G.v, 11.5, 9),
  "Shiny Vault VMAX": pair(G.sparkle, G.vmax, 11.5, 9.5),
  "Shiny Vault Gold": pair(G.sparkle, G.coin, 11.5, 10.5),
  // Evolutions a Base Set
  "Rare Holo EX": { w: 24, d: "M2 2h6.5L12 8l3.5-6H22l-6.5 10L22 22h-6.5L12 16l-3.5 6H2l6.5-10Z" },
  "Rare BREAK": { w: 24, d: "M11 1 1.5 12 7 18.5 13.5 6ZM13 23l9.5-11L17 5.5 10.5 18Z" },
  "Retro Secret Rare": secret,
};

function hexagon(cx: number, cy: number, r: number): string {
  return poly(Array.from({ length: 6 }, (_, i): Point => [cx + r * Math.sin((i * Math.PI) / 3), cy - r * Math.cos((i * Math.PI) / 3)]));
}

function ray(deg: number): string {
  const a = (deg * Math.PI) / 180;
  const p = (r: number, side: number): Point => [12 + r * Math.sin(a) + side * Math.cos(a), 12 - r * Math.cos(a) + side * Math.sin(a)];
  return poly([p(7, -1.6), p(11.8, 0), p(7, 1.6)]);
}

/** Kresba značky; neznámá rarita ze sady, kterou appka ještě nezná, dostane hvězdu. */
export const markShape = (rarity: string): Mark => MARKS[rarity] ?? MARKS.Rare;
export const hasMark = (rarity: string) => rarity in MARKS;

/** Značka vzácnosti: `owned: false` = jen obrys. Velikost dává písmo kolem (výška 1em). */
export function rarityMark(rarity: string, owned = true): Element {
  const { w, d } = markShape(rarity);
  const box = h("template");
  box.innerHTML = `<svg class="mark${owned ? "" : " mark--missing"}" viewBox="-1 -1 ${w + 2} 26" role="img"><path fill-rule="evenodd" d="${d}"/></svg>`;
  const svg = box.content.firstElementChild!;
  svg.setAttribute("aria-label", rarity);
  return svg;
}
