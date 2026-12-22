import { describe, expect, it } from "vitest";
import { PACKS } from "../odds";
import { contrast, DEFAULT_COLORS, themeVars } from "./theme";

describe("barvy podle sady", () => {
  const all: [string, [string, string]][] = [["výchozí", DEFAULT_COLORS], ...Object.entries(PACKS).map(([id, p]) => [id, p.colors] as [string, [string, string]])];

  it.each(all)("%s: barva motivu je čitelná na pozadí i pod textem", (_id, colors) => {
    const vars = themeVars(colors);
    expect(contrast(vars["--tint"], "#11131a")).toBeGreaterThanOrEqual(7);
    expect(contrast(vars["--tint"], vars["--tint-ink"])).toBeGreaterThanOrEqual(4.5);
  });

  it("základ je vždy tmavý, i když ho má sada sytý", () => {
    for (const [, colors] of all) expect(contrast(themeVars(colors)["--set-1"], "#000000")).toBeLessThan(2);
  });

  it("dost světlou barvu sady nemění", () => {
    expect(themeVars(["#1f3c88", "#6fd3ff"])["--tint"]).toBe("#6fd3ff");
  });
});
