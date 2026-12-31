import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";

/**
 * Doplní do dist/sw.js seznam souborů z buildu a verzi odvozenou z nich.
 * Service worker se tak změní jen s novým kódem aplikace: nové soubory si
 * předem uloží a mezipaměť se starými smaže (denní nasazení kvůli cenám ho nemění).
 */
function serviceWorkerBuild(): Plugin {
  return {
    name: "booster-lab:sw-build",
    apply: "build",
    async writeBundle(options, bundle) {
      const file = join(options.dir ?? "dist", "sw.js");
      const source = await readFile(file, "utf8");
      const assets = Object.keys(bundle)
        .filter((name) => !name.endsWith(".html"))
        .sort();
      // i samotná stránka: service worker ji ukládá jen při instalaci nové verze
      const page = await readFile(join(options.dir ?? "dist", "index.html"), "utf8");
      const version = createHash("sha256").update(source).update(page).update(assets.join("\n")).digest("hex").slice(0, 10);
      const line = /^const BUILD = .*;$/m;
      if (!line.test(source)) throw new Error("public/sw.js: chybí řádek `const BUILD = …;`");
      await writeFile(file, source.replace(line, `const BUILD = ${JSON.stringify({ version, assets })};`));
    },
  };
}

/** Otisky souborů databáze skeneru: aplikace je dává do adres, aby se stahovaly jen změněné. */
function scanVersions(): Record<string, string> {
  const dir = join(import.meta.dirname, "public/data/scan");
  return Object.fromEntries(readdirSync(dir).map((name) => [name, createHash("sha256").update(readFileSync(join(dir, name))).digest("hex").slice(0, 10)]));
}

export default defineConfig({
  define: { __SCAN_VERSIONS__: JSON.stringify(scanVersions()) },
  // Relativní cesty, aby aplikace fungovala i v podsložce (např. GitHub Pages).
  base: "./",
  build: { target: "es2022" },
  plugins: [serviceWorkerBuild()],
});
