// Paleta aplikace podle sady. Ze dvou barev obalu (PackProfile.colors) se spočítá celá sada
// tmavých ploch, textů a jedné výrazné barvy; nová sada proto nepotřebuje žádnou další práci.
// Nastavují se proměnné na <html> (setTheme) nebo na prvku s třídou `themed` (setStyle):
//   --ground     podklad obrazovky, tmavý v odstínu sady
//   --hole       díra: místo chybějící karty, pole k psaní, spodní lišta
//   --raise      ovládací prvky a okna
//   --ink        hlavní text
//   --soft       vedlejší text
//   --gap        číslo karty, která chybí
//   --key        jediná výrazná barva: otevřít balíček, hlavní akce, co je nové
//   --key-ink    text na ploše --key
//   --set-1, --set-2   barvy obalu pro světla při otevírání a odhalení
// Všechny texty mají kontrast aspoň 4,5 : 1, test to hlídá i pro náhodné barvy.
import { packProfile } from "../odds";

type Rgb = [number, number, number];
type Lch = [l: number, c: number, h: number];
type Colors = [base: string, accent: string];
export type Palette = Record<"ground" | "hole" | "raise" | "ink" | "soft" | "gap" | "key" | "keyInk", string>;

/** Obrazovky bez sady (Více, Moje karty): šedá bez vlastní barvy, tu nosí jen sady. */
export const DEFAULT_COLORS: Colors = ["#23272b", "#eceff1"];

/**
 * Ruční úprava, když barvy obalu nesedí k tomu, jak sada působí: podklad (jen odstín a sytost)
 * a výrazná barva. Barvy v odds.ts zůstávají pro potisk rubu balíčku.
 */
const OVERRIDES: Record<string, { ground?: string; key?: string }> = {
  me2pt5: { ground: "#0c5a63", key: "#ffc93c" }, // petrolejová a zlatá z loga Ascended Heroes
  zsv10pt5: { key: "#5cc8e8" }, // modré blesky Black Bolt, na obalu je jinak jen šedá
  me5: { ground: "#5a1c63", key: "#f3a6ff" }, // fialové plameny Pitch Black, základ obalu je černý
};

const parse = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);

function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Kontrast dvou barev podle WCAG (1–21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// OKLCH: stejná změna světlosti vypadá u všech odstínů stejně, takže jeden předpis dá
// srovnatelnou paletu pro červenou i modrou sadu.
function toLch(hex: string): Lch {
  const [r, g, b] = parse(hex).map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
}

function toLinearRgb([L, C, H]: Lch): Rgb {
  const [A, B] = [C * Math.cos(H), C * Math.sin(H)];
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** Barva mimo rozsah displeje ztrácí sytost, ne odstín. */
function toHex([l, c, h]: Lch): string {
  let rgb = toLinearRgb([l, c, h]);
  while (c > 0 && rgb.some((v) => v < -0.0005 || v > 1.0005)) rgb = toLinearRgb([l, (c = Math.max(0, c - 0.004)), h]);
  const byte = (v: number) => {
    const x = Math.min(1, Math.max(0, v));
    return Math.round((x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055) * 255);
  };
  return "#" + rgb.map((v) => byte(v).toString(16).padStart(2, "0")).join("");
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Zesvětluje barvu, dokud nemá na všech plochách `on` aspoň daný kontrast. */
function readable([l, c, h]: Lch, on: string[], min: number): string {
  let hex = toHex([l, c, h]);
  while (l < 1 && on.some((bg) => contrast(hex, bg) < min)) hex = toHex([(l = Math.min(1, l + 0.01)), c, h]);
  return hex;
}

export function palette([base, accent]: Colors): Palette {
  const [baseL, baseC, baseH] = toLch(base);
  const key = toLch(accent);
  // Základ obalu bývá skoro černý a odstín v něm není vidět: pak ho dá výrazná barva.
  const plain = baseC < 0.022;
  const h = plain && key[1] >= 0.03 ? key[2] : baseH;
  const c = plain ? clamp(key[1] * 0.45, baseC, 0.06) : clamp(baseC * 0.72, 0.046, 0.088);
  // Sada se světlým obalem má podklad o něco světlejší, s černým tmavší.
  const l = plain && baseL < 0.2 ? 0.205 : 0.24 + 0.05 * clamp((baseL - 0.55) / 0.4, 0, 1);

  const ground = toHex([l, c, h]);
  const hole = toHex([l - 0.06, c * 0.8, h]);
  const raise = toHex([l + 0.07, c * 1.15, h]);
  const all = [ground, hole, raise];
  const keyHex = readable([Math.max(key[0], 0.68), key[1], key[2]], all, 4.6);
  const inks = [toHex([0.2, Math.min(key[1], 0.05), key[2]]), "#ffffff"];
  return {
    ground,
    hole,
    raise,
    ink: toHex([0.975, 0.008, h]),
    // vedlejší text i na nejsvětlejší ploše (pole a tlačítka na panelu, --surface-3)
    soft: readable([0.8, c * 0.55, h], all, 6.4),
    gap: readable([0.66, c * 1.5, h], [ground, hole], 4.6),
    key: keyHex,
    keyInk: contrast(inks[0], keyHex) >= contrast(inks[1], keyHex) ? inks[0] : inks[1],
  };
}

/** Barvy, ze kterých se počítá paleta sady (bez sady neutrální). */
export function themeColors(setId?: string): Colors {
  if (!setId) return DEFAULT_COLORS;
  const [base, accent] = packProfile(setId).colors;
  const own = OVERRIDES[setId];
  return [own?.ground ?? base, own?.key ?? accent];
}

function themeVars(setId?: string): Record<string, string> {
  const p = palette(themeColors(setId));
  return {
    "--ground": p.ground,
    "--hole": p.hole,
    "--raise": p.raise,
    "--ink": p.ink,
    "--soft": p.soft,
    "--gap": p.gap,
    "--key": p.key,
    "--key-ink": p.keyInk,
    "--set-1": p.ground,
    "--set-2": setId ? packProfile(setId).colors[1] : p.soft,
  };
}

const styles = new Map<string, string>();

/**
 * Barvy jedné sady jako atribut style pro prvek s třídou `themed` (okno sady, detail karty):
 * uvnitř platí stejné proměnné jako na obrazovce té sady.
 */
export function setStyle(setId: string): string {
  let style = styles.get(setId);
  if (!style) {
    style = Object.entries(themeVars(setId))
      .map(([name, value]) => `${name}: ${value}`)
      .join("; ");
    styles.set(setId, style);
  }
  return style;
}

/** Zabarví aplikaci podle sady; bez sady vrátí neutrální barvy. */
export function setTheme(setId?: string) {
  const vars = themeVars(setId);
  for (const [name, value] of Object.entries(vars)) document.documentElement.style.setProperty(name, value);
  // lišta telefonu nad aplikací navazuje na horní okraj stránky
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", vars["--ground"]);
}
