// Naše sady a podsady v TCGdex. Sdílí aplikace (src/prices.ts) i skripty (scripts/tcgdex.mjs),
// proto je v čistém JavaScriptu (typy v .d.ts).
//
// Hlavní sady se jinak párují podle názvu; tady jsou jen ty, u kterých to nestačí nebo by
// se jméno mohlo rozejít, a všechny podsady (v TCGdex samostatné sady).
export const TCGDEX_IDS = {
  base1: "base1",
  me55c: "30th-c",
  cel25c: "cel25cc",
  swsh9tg: "swsh9tg",
  swsh11tg: "swsh11tg",
  swsh12tg: "swsh12tg",
  swsh12pt5gg: "swsh12.5gg",
  swsh45sv: "swsh4.5sv",
};

/** Galerie mají v TCGdex stejná čísla jako my (TG03, GG44, SV107); reprinty se párují podle jména. */
const GALLERY_DIGITS = { TG: 2, GG: 2, SV: 3 };

/** Číslo karty tak, jak je vytištěné: „TG03“, „SV107“, „CC5“, „44“. */
export const printedNumber = (number, prefix = "") => prefix + String(number).padStart(GALLERY_DIGITS[prefix] ?? 0, "0");

export const isGallery = (prefix) => prefix in GALLERY_DIGITS;

// „Rayquaza-EX“ ~ „Rayquaza EX“, „Palkia LV.X“ ~ „Palkia“, „Umbreon ★“ ~ „Umbreon ☆“,
// „Gardevoir ex δ“ ~ „Gardevoir ex“
export const normName = (name) =>
  name
    .toLowerCase()
    .replace(/\s+lv\.x$/, "")
    .replace(/[★☆δ]/g, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
