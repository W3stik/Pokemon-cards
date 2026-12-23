import { describe, expect, it } from "vitest";
import { PACKS } from "../odds";
import { contrast, DEFAULT_COLORS, palette, themeColors } from "./theme";

type Colors = [string, string];

/** Dvojice text × plocha, které se v aplikaci opravdu potkají. */
function failures(colors: Colors): string[] {
  const p = palette(colors);
  const pairs: [string, string, string][] = [
    ...(["ground", "hole", "raise"] as const).flatMap((bg) =>
      (["ink", "soft", "key"] as const).map((fg): [string, string, string] => [`${fg} na ${bg}`, p[fg], p[bg]]),
    ),
    ["gap na hole", p.gap, p.hole],
    ["gap na ground", p.gap, p.ground],
    ["keyInk na key", p.keyInk, p.key],
    // zelená a červená (base.css) mají v každé sadě stejný odstín
    ["good na ground", "#7ee0b5", p.ground],
    ["danger na ground", "#ff9a94", p.ground],
    ["danger na raise", "#ff9a94", p.raise],
  ];
  return pairs.filter(([, fg, bg]) => contrast(fg, bg) < 4.5).map(([name, fg, bg]) => `${name}: ${contrast(fg, bg).toFixed(2)} (${fg}, ${bg})`);
}

describe("paleta sady", () => {
  const all: [string, Colors][] = [["bez sady", DEFAULT_COLORS], ...Object.keys(PACKS).map((id): [string, Colors] => [id, themeColors(id)])];

  it.each(all)("%s: všechny texty mají kontrast aspoň 4,5 : 1", (_id, colors) => {
    expect(failures(colors)).toEqual([]);
  });

  it("vyjde i pro barvy, které zatím žádná sada nemá", () => {
    const steps = ["00", "40", "80", "c0", "ff"];
    const colors = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`)));
    const bad = colors.flatMap((base) => colors.filter((_, i) => i % 4 === 0).flatMap((accent) => failures([base, accent]).map((f) => `${base} ${accent} ${f}`)));
    expect(bad).toEqual([]);
  });

  it("podklad je vždy tmavý, díra tmavší a ovládací prvek světlejší", () => {
    for (const [id, colors] of all) {
      const p = palette(colors);
      expect(contrast(p.ground, "#000000"), id).toBeLessThan(2);
      expect(contrast(p.hole, "#000000"), id).toBeLessThan(contrast(p.ground, "#000000"));
      expect(contrast(p.raise, "#000000"), id).toBeGreaterThan(contrast(p.ground, "#000000"));
    }
  });

  it("dost světlou výraznou barvu sady nemění", () => {
    expect(palette(["#1f3c88", "#6fd3ff"]).key).toBe("#6fd3ff");
  });
});
