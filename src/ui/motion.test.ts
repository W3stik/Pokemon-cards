import { describe, expect, it } from "vitest";
import { follow, keyframes, springBack, throwPath } from "./motion";

describe("odhození karty", () => {
  it("začne tam, kde ji prst pustil, a jeho rychlostí", () => {
    const path = throwPath({ x: 40, y: -10, rot: 5 }, 2.5, -0.5, 600);
    expect(path.at(0)).toEqual({ x: 40, y: -10, rot: 5 });
    expect(path.at(8).x - path.at(0).x).toBeCloseTo(20, 0);
  });

  it("doletí mimo obrazovku i po pomalém puštění a klepnutí", () => {
    for (const [vx, vy] of [[-1, -0.25], [0.05, 0], [0, -0.6]]) {
      const path = throwPath({ x: 0, y: 0, rot: 0 }, vx, vy, 600);
      const end = path.at(path.duration);
      expect(Math.hypot(end.x, end.y - 0.0008 * path.duration ** 2)).toBeGreaterThanOrEqual(595);
      expect(Math.sign(end.x)).toBe(Math.sign(vx) + 0);
    }
  });

  it("rychlejší švih letí kratší dobu", () => {
    const at = (v: number) => throwPath({ x: 0, y: 0, rot: 0 }, v, 0, 600).duration;
    expect(at(4)).toBeLessThan(at(1));
    expect(at(1)).toBeLessThan(420);
  });
});

describe("návrat na balík", () => {
  it("naváže na polohu i rychlost prstu a skončí přesně na místě", () => {
    const path = springBack({ x: 80, y: 20, rot: 6 }, 0.4, 0);
    expect(path.at(0).x).toBeCloseTo(80);
    expect((path.at(2).x - path.at(0).x) / 2).toBeCloseTo(0.4, 1);
    expect(Math.abs(path.at(path.duration - 1).x)).toBeLessThan(1.5);
    expect(path.at(path.duration)).toEqual({ x: 0, y: 0, rot: 0 });
  });
});

describe("pomůcky", () => {
  it("vyhlazení nezávisí na délce snímku", () => {
    const once = 1 - follow(32, 90);
    const twice = (1 - follow(16, 90)) ** 2;
    expect(once).toBeCloseTo(twice, 10);
  });

  it("klíčové snímky pokryjí celou dráhu", () => {
    const frames = keyframes(springBack({ x: 10, y: 0, rot: 0 }, 0, 0), (p, k) => ({ opacity: k, left: `${p.x}px` }));
    expect(frames[0]).toEqual({ opacity: 0, left: "10px" });
    expect(frames[frames.length - 1]).toEqual({ opacity: 1, left: "0px" });
  });
});
