import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RARITIES } from "../../odds";
import type { Card, SetInfo } from "../../types";
import { hasMark, markShape } from "./rarity";

const DATA = join(__dirname, "../../../public/data");
const read = (file: string) => JSON.parse(readFileSync(join(DATA, file), "utf8"));

describe("značky vzácnosti", () => {
  it("každá rarita má svou kresbu", () => {
    expect(Object.keys(RARITIES).filter((r) => !hasMark(r))).toEqual([]);
  });

  it("v jedné sadě nemají dvě rarity stejnou značku", () => {
    for (const set of read("sets.json") as SetInfo[]) {
      const rarities = [...new Set((read(`${set.id}.json`) as Card[]).map((c) => c.rarity))];
      const shapes = new Map<string, string>();
      for (const r of rarities) {
        const { d } = markShape(r);
        expect(shapes.get(d), `${set.name}: ${r}`).toBeUndefined();
        shapes.set(d, r);
      }
    }
  });
});
