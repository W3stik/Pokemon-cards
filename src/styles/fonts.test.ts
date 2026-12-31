import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cs } from "../i18n/cs";
import { en } from "../i18n/en";

const ROOT = join(__dirname, "../..");

/** Texty slovníku včetně zdrojového kódu skloňovacích funkcí. */
const texts = (value: unknown): string =>
  typeof value === "object" && value !== null ? Object.values(value).map(texts).join("") : String(value);

describe("písmo", () => {
  it("má všechna písmena latinky, která jsou v textech a jménech karet", () => {
    const css = readFileSync(join(__dirname, "fonts.css"), "utf8");
    const ranges = [...css.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/g)].map((m) => [parseInt(m[1], 16), parseInt(m[2] ?? m[1], 16)]);
    const data = join(ROOT, "public/data");
    const files = [...readdirSync(data).filter((f) => f !== "prices.json" && f.endsWith(".json")).map((f) => join(data, f)), join(data, "scan/index.json")];
    const all = texts(cs) + texts(en) + files.map((f) => readFileSync(f, "utf8")).join("");
    const missing = [...new Set(all)].filter((c) => /\p{Script=Latin}/u.test(c) && !ranges.some(([a, b]) => c.codePointAt(0)! >= a && c.codePointAt(0)! <= b));
    expect(missing).toEqual([]);
  });
});
