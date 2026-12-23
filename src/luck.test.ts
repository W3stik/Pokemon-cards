import { describe, expect, it } from "vitest";
import { deviation, type LuckRow, luckSummary, tooEarly, USUAL } from "./luck";

const row = (rarity: string, actual: number, expected: number): LuckRow => ({ rarity, actual, expected });

describe("měřák štěstí", () => {
  it("nula z ničeho není smůla, nula z mnoha ano", () => {
    expect(tooEarly(0, 0.2)).toBe(true);
    expect(tooEarly(1, 0.05)).toBe(true);
    expect(Math.abs(deviation(0, 0.2))).toBeLessThan(USUAL);
    expect(tooEarly(0, 6)).toBe(false);
    expect(deviation(0, 6)).toBeLessThan(-USUAL);
    // několik karet, které se skoro nečekaly, je štěstí i s malým očekáváním
    expect(tooEarly(4, 0.3)).toBe(false);
  });

  it("stejný poměr znamená víc, když je balíčků víc", () => {
    expect(deviation(4, 3)).toBeLessThan(USUAL);
    expect(deviation(133, 100)).toBeGreaterThan(USUAL);
    expect(deviation(100, 100)).toBeCloseTo(0, 1);
  });

  it("souhrn počítá jen vzácnější karty a řekne, kolik balíčků ještě chybí", () => {
    expect(luckSummary([], 0).mood).toBe("none");
    expect(luckSummary([row("Illustration Rare", 1, 1), row("Double Rare", 9, 2)], 10)).toMatchObject({ mood: "early", actual: 1, packsLeft: 20 });
    expect(luckSummary([row("Illustration Rare", 12, 11), row("Double Rare", 0, 20)], 100)).toMatchObject({ mood: "usual", actual: 12 });
    expect(luckSummary([row("Ultra Rare", 28, 11)], 100).mood).toBe("veryLucky");
    expect(luckSummary([row("Ultra Rare", 6, 11)], 100).mood).toBe("unlucky");
    expect(luckSummary([row("Ultra Rare", 0, 11)], 100).mood).toBe("veryUnlucky");
    // sada bez vzácnějších rarit se počítá celá
    expect(luckSummary([row("Holo Rare", 10, 10)], 30)).toMatchObject({ mood: "usual", actual: 10 });
  });
});
