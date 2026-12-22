// Barvy aplikace podle sady: každá obrazovka se sadou se zabarví podle jejího obalu.
// Nastavují se proměnné na <html>, styly používají jen je (viz base.css):
//   --set-1      tmavý základ sady (pozadí, stíny)
//   --set-2      výrazná barva sady tak, jak je v profilu (záře, přechody)
//   --tint       --set-2 zesvětlená tak, aby se na tmavém pozadí dala číst (text, ikony, tlačítka)
//   --tint-ink   barva textu na ploše --tint
import { packProfile } from "../odds";

type Rgb = [number, number, number];

const BG = "#11131a";
/** Barvy mimo obrazovky sad (obchod, nastavení, Moje karty). */
export const DEFAULT_COLORS: [string, string] = ["#232a45", "#ffcb3d"];

const parse = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const format = (rgb: Rgb) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Kontrast dvou barev podle WCAG (1–21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Zesvětluje barvu k bílé, dokud nemá na pozadí aplikace kontrast aspoň `min`. */
export function legible(hex: string, min = 7): string {
  const from = parse(hex);
  for (let k = 0; k < 1; k += 0.04) {
    const color = format(from.map((v) => v + (255 - v) * k) as Rgb);
    if (contrast(color, BG) >= min) return color;
  }
  return "#ffffff";
}

export function themeVars([base, accent]: [string, string]): Record<string, string> {
  const tint = legible(accent);
  const ink = "#12131a";
  return { "--set-1": base, "--set-2": accent, "--tint": tint, "--tint-ink": contrast(ink, tint) >= 4.5 ? ink : "#ffffff" };
}

/** Zabarví aplikaci podle sady; bez sady vrátí výchozí barvy. */
export function setTheme(setId?: string) {
  const vars = themeVars(setId ? packProfile(setId).colors : DEFAULT_COLORS);
  for (const [name, value] of Object.entries(vars)) document.documentElement.style.setProperty(name, value);
}
