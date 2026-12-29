// Povrch každé karty jako data: jaká fólie, kde na kartě leží, jestli má reliéf a jak silně
// svítí. Vybírá se podle éry sady, rarity, provedení a druhu karty (Tera a Mega ex mají jinou
// fólii než obyčejná ex téže rarity). Kreslí to renderer.ts.
//
// Vychází z fotek a popisů skutečných karet. Kde podklady chybí, je u řádku „odhad“;
// souhrn odhadů je v CLAUDE.md (Povrchy karet).
import type { Card, Variant } from "../../types";

/** Druh fólie; pořadí určuje číslo v shaderu (shader.ts). */
export const MATERIALS = [
  "paper", // bez fólie: lesklý papír
  "mirage", // vodorovné měkké duhové pruhy (Rare od Scarlet & Violet)
  "pillar", // šikmé úzké pruhy „/“ a drobné hvězdičky (ex, V, Illustration Rare)
  "ultra", // široké vodorovné zóny a jemné třpytky (Tera, Mega, SIR)
  "silver", // ploché zrcadlo bez duhy, dvoutónový vzor (reverse holo)
  "starlight", // hvězdy ve více hloubkách (Base Set)
  "starburst", // větší ostré hvězdy v jedné rovině (Evolutions)
  "confetti", // hustě naskládané barevné vločky (Celebrations Classic Collection)
  "bars", // svislé vlasové linky (Sword & Shield)
  "tinsel", // vodorovné ostré linky (Black Bolt / White Flare)
  "columns", // svislé duhové sloupce (éra XY)
  "prism", // mřížka čtvercových hranolů (BREAK)
  "crosshatch", // velké kosočtverce z pásů ±45° (Radiant)
  "diamonds", // kosočtverce ACE SPEC
  "fireworks", // soustředné čárky (Pikachu Rare)
  "wash", // široká hladká duha (30th Celebration, míčky z Prismatic Evolutions)
  "sand", // jemný barevný písek (Rainbow Rare)
  "gold", // zlatý písek (Hyper Rare, Secret Rare)
  "engrave", // rytina v jedné barvě (Black White Rare, Mega Hyper Rare)
  "stardust", // zlatý rámeček z vloček a hvězdiček (Classic Collection z 30th Celebration)
  "sheen", // hladká fólie bez vzoru (Celebrations)
] as const;
export type Material = (typeof MATERIALS)[number];

/** Reliéf vyražený do karty. */
export const RELIEFS = [
  "none",
  "fingerprint", // vlnité, skoro rovnoběžné linky přes celou kartu
  "contour", // linky, které obtékají kresbu
  "leather", // zmačkaná kůže (Amazing Rare)
  "subject", // linky jen na Pokémonovi (Radiant)
] as const;
export type Relief = (typeof RELIEFS)[number];

/** Vzor vyražený do fólie; kreslí ho pattern.ts. */
export type Stamp = "pebbles" | "arrows" | "ball" | "masterball" | "energy" | "ball-mosaic" | "masterball-mosaic";

/** Obdélník ve zlomcích obrázku karty: zleva, shora, zprava a zdola (vše od levého horního rohu). */
export type Rect = readonly [number, number, number, number];

export interface Finish {
  material: Material;
  /** Kolik fólie je v okně ilustrace, na těle karty a na okraji (0–1). */
  where: readonly [window: number, body: number, border: number];
  /** Kolik fólie prosvítá přes Pokémona (pod ním bývá krycí bílá). */
  subject: number;
  relief: Relief;
  /** Rozteč linek reliéfu v mm. */
  pitch: number;
  /** Sklon linek reliéfu (0 = hladká). */
  depth: number;
  strength: number;
  /** O kolik fólie ztmaví potisk mimo světlo (kov je tmavší než papír). */
  dim: number;
  /** 0 = fólie si drží vlastní barvu, 1 = barví ji inkoust nad ní. */
  tint: number;
  /** Kolik fólie prosvítá i tmavým inkoustem. */
  lift: number;
  /** Rozsvícená zrnka: podíl vloček, které zablýsknou. */
  glitter: number;
  /** Zrnitost samotné fólie. */
  grain: number;
  /** Lesk laku a jeho šířka (vyšší = matnější). */
  gloss: number;
  rough: number;
  /** Volitelné doladění fólie: význam podle materiálu (viz shader.ts). */
  tune: readonly [number, number, number, number];
  stamp?: Stamp;
  /** Zlatý kov místo stříbrného. */
  golden?: boolean;
  /** Jemné duhové pruhy, které se k potisku přičtou; jinak fólie skládá světlo jako kov (viz shader.ts). */
  film?: boolean;
}

const FINISH: Finish = {
  material: "paper",
  where: [0, 0, 0],
  subject: 0.2,
  relief: "none",
  pitch: 0.6,
  depth: 0,
  strength: 1,
  dim: 0.14,
  tint: 0.7,
  lift: 0,
  glitter: 0,
  grain: 0,
  gloss: 0.11,
  rough: 0.05,
  tune: [0, 0, 0, 0],
};

const make = (over: Partial<Finish>): Finish => ({ ...FINISH, ...over });

const WINDOW = [1, 0, 0] as const;
const FACE = [1, 1, 1] as const;
const BODY = [0, 1, 0] as const;

/** Obyčejná karta: jen lehce lesklý papír. */
export const PAPER = make({ gloss: 0.09, rough: 0.09 });

// --- Scarlet & Violet, Mega Evolution ----------------------------------------------------
const MIRAGE = make({ film: true, material: "mirage", where: [1, 0, 0.85], subject: 0.12, tint: 0.5, dim: 0.42, strength: 1.25, lift: 0.08 });
const TINSEL = make({ material: "tinsel", where: WINDOW, subject: 0.12 });
/** tune: rozteč pruhů (mm), jejich šířka (podíl rozteče), úhel (°), hvězdičky. */
const PILLAR = make({ film: true, material: "pillar", where: FACE, subject: 0.35, tune: [12, 0.105, 50, 1], lift: 0.06, dim: 0.26, tint: 0.45, strength: 1.25 });
const PILLAR_ETCHED = make({ ...PILLAR, film: false, lift: 0, dim: 0.04, strength: 1.05, relief: "fingerprint", pitch: 0.55, depth: 0.2, subject: 0.6, gloss: 0.08, rough: 0.16, tune: [13, 0.17, 50, 0] });
const ULTRA = make({ material: "ultra", where: FACE, subject: 0.6, relief: "contour", pitch: 0.5, depth: 0.22, glitter: 0.6, grain: 0.3, gloss: 0.06, rough: 0.12, lift: 0, dim: 0.03, strength: 1.2 });
const ILLUSTRATION = make({ ...PILLAR, subject: 0.45, tune: [15, 0.15, 50, 0.35], gloss: 0.14 });
const SPECIAL = make({ ...ULTRA, glitter: 0.8, grain: 0.42 });
const REVERSE = make({ material: "silver", where: BODY, tint: 1, dim: 0.16, strength: 1.1, stamp: "pebbles", tune: [0.05, 0, 0, 0], gloss: 0.1 });
const GOLD = make({ material: "gold", where: FACE, golden: true, subject: 0.5, relief: "contour", pitch: 0.6, depth: 0.2, glitter: 0.7, grain: 0.6, tint: 0.95, gloss: 0.05, rough: 0.12, dim: 0.36, strength: 1.2, tune: [0.16, 0, 0, 0] });
const BALL_MOSAIC = make({ material: "wash", where: FACE, subject: 0.25, relief: "fingerprint", pitch: 0.42, depth: 0.16, grain: 0.3, gloss: 0.08, rough: 0.14, tune: [70, 1, 0, 0], stamp: "ball-mosaic" });

// --- Sword & Shield ----------------------------------------------------------------------
const BARS = make({ material: "bars", where: WINDOW, subject: 0.2 });
/** V: širší šikmé pruhy než u ex, okraj je černý, takže se v něm fólie jen mihne. */
const V_CARD = make({ ...PILLAR, film: false, lift: 0, dim: 0.04, strength: 1.05, tune: [15, 0.2, 45, 0], grain: 0.45, subject: 0.35 });
const VMAX = make({ ...V_CARD, relief: "contour", pitch: 0.55, depth: 0.16, subject: 0.6, gloss: 0.08, rough: 0.15 });
const FULL_ART = make({ ...V_CARD, relief: "fingerprint", pitch: 0.62, depth: 0.2, subject: 0.6, gloss: 0.07, rough: 0.17 });
/** Alternate art: zepředu skoro obyčejný tisk, ze strany se rozsvítí i tmavé plochy. */
const ALT_ART = make({ ...FULL_ART, relief: "contour", pitch: 0.6, depth: 0.26, lift: 0.14, subject: 0.75, strength: 1.1 });
const RAINBOW = make({ material: "sand", where: FACE, subject: 0.7, strength: 1.6, grain: 0.35, glitter: 1.1, tint: 0.85, dim: 0.03, gloss: 0.05, rough: 0.16, relief: "fingerprint", pitch: 0.5, depth: 0.1 });
const GOLD_SWSH = make({ ...GOLD, relief: "fingerprint", pitch: 0.6, depth: 0.12, subject: 0.3 });
const GALLERY = make({ material: "wash", where: [1, 1, 0], subject: 0.2, glitter: 0.35, grain: 0.5, tune: [44, 0, 0, 0] });
const SHINY_VAULT = make({ material: "sheen", where: WINDOW, subject: 0.15, relief: "fingerprint", pitch: 0.42, depth: 0.16, tune: [0.8, 0, 0, 0], dim: 0.16, strength: 1.4 });
const SHINY_FULL = make({ ...RAINBOW, strength: 1.5, subject: 0.45, tint: 0.7 });

// --- XY, Base Set a reprinty ----------------------------------------------------------------
/** tune: rozteč sloupců (mm), šířka (podíl rozteče), –, – */
const COLUMNS = make({ material: "columns", where: FACE, subject: 0.3, tune: [11, 0.2, 0, 0], gloss: 0.16, rough: 0.05 });
const CONFETTI = make({ material: "confetti", where: WINDOW, subject: 0.3, relief: "fingerprint", pitch: 0.5, depth: 0.1, strength: 1.6, tint: 0.85, gloss: 0.06, rough: 0.18 });

const PREFIX = (id: string) => id.slice(0, id.lastIndexOf("-"));

export type Era = "base" | "xy" | "swsh" | "sv" | "mega";

export function eraOf(cardId: string): Era {
  const set = PREFIX(cardId);
  if (/^base/.test(set)) return "base";
  if (/^xy/.test(set)) return "xy";
  if (/^(swsh|cel)/.test(set)) return "swsh";
  if (/^me/.test(set)) return "mega";
  return "sv";
}

/**
 * Tera a Mega ex mají jinou fólii než obyčejná ex. Druh je v datech karty (`subtypes`);
 * Mega se pozná i podle jména, Tera bez údaje v datech poznat nejde.
 */
export const isTera = (card: Card) => card.subtypes.includes("Tera");
export const isMega = (card: Card) => card.subtypes.includes("MEGA") || /^(Mega |M (?=.*-?EX$))/.test(card.name);

type Pick = (card: Card, era: Era) => Finish;
const always = (finish: Finish): Pick => () => finish;

/** Povrch podle rarity (normální provedení). Každá rarita z RARITIES tu má řádek. */
const BY_RARITY: Record<string, Pick> = {
  // 30th Celebration nemá kartu bez fólie, běžné mají širokou pastelovou duhu
  Common: (card) => (PREFIX(card.id) === "me55" ? make({ material: "wash", where: [1, 0, 0.9], subject: 0.15, tune: [60, 0, 0, 0] }) : PAPER),
  Uncommon: (card) => BY_RARITY.Common(card, eraOf(card.id)),
  "Basic Energy": always(PAPER),
  Rare: (card, era) => {
    const set = PREFIX(card.id);
    // hlavní sada Celebrations: všechny karty hladká fólie bez vzoru
    if (set === "cel25") return make({ material: "sheen", where: WINDOW, subject: 0.2, tune: [0.6, 0, 0, 0] });
    if (/^[rz]sv10pt5$/.test(set)) return TINSEL;
    return era === "sv" || era === "mega" ? MIRAGE : PAPER;
  },
  "Double Rare": (card) => (isTera(card) || isMega(card) ? ULTRA : PREFIX(card.id) === "me55" ? make({ ...PILLAR, glitter: 0.5 }) : PILLAR),
  "Ultra Rare": (card) => (isTera(card) || isMega(card) ? SPECIAL : PILLAR_ETCHED),
  "Illustration Rare": always(ILLUSTRATION),
  "Special Illustration Rare": always(SPECIAL),
  "Hyper Rare": (card) => (/^sv(4pt5|8pt5)$/.test(PREFIX(card.id)) ? make({ ...GOLD, depth: 0.3, gloss: 0.1 }) : GOLD),
  "Mega Hyper Rare": always(make({ material: "engrave", where: FACE, golden: true, subject: 1, relief: "contour", pitch: 0.7, depth: 0.3, strength: 1, tint: 1, dim: 0.4, grain: 0.3, gloss: 0.05, rough: 0.1, tune: [0.3, 0, 0, 0] })),
  "Mega Attack Rare": always(make({ ...SPECIAL, strength: 1.2, pitch: 0.65, depth: 0.28, subject: 0.8, gloss: 0.1 })),
  "Futuristic Rare": always(make({ ...SPECIAL, material: "wash", tune: [38, 0, 1, 0], subject: 0.9 })), // reliéf je odhad
  "Black White Rare": always(make({ material: "engrave", where: FACE, subject: 1, relief: "contour", pitch: 0.55, depth: 0.3, strength: 0.45, tint: 1, dim: 0.24, lift: 0.025, gloss: 0.06, rough: 0.1, tune: [0.12, 1, 0, 0] })),
  "Pikachu Rare": always(make({ material: "fireworks", where: FACE, subject: 0.75, strength: 1.75, tint: 0.55 })),
  "ACE SPEC Rare": always(make({ material: "diamonds", where: FACE, subject: 0.4, relief: "fingerprint", pitch: 0.5, depth: 0.08, grain: 0.3, strength: 0.55, gloss: 0.05, tint: 0.95 })), // velikost kosočtverců je odhad
  "Shiny Rare": always(make({ ...PILLAR_ETCHED, where: [1, 0.35, 1], subject: 0.35 })),
  "Shiny Ultra Rare": always(PILLAR_ETCHED),

  "Rare Holo": (card) => (PREFIX(card.id) === "cel25" ? BY_RARITY.Rare(card, "swsh") : BARS),
  "Rare Holo V": always(V_CARD),
  "Rare Holo VMAX": always(VMAX),
  "Rare Holo VSTAR": always(VMAX),
  "Rare Ultra": (_card, era) => (era === "xy" ? make({ ...COLUMNS, relief: "fingerprint", pitch: 0.55, depth: 0.28, subject: 0.6, gloss: 0.08, rough: 0.16 }) : FULL_ART),
  "Alternate Art": always(ALT_ART),
  "Alternate Art VMAX": always(ALT_ART),
  "Rare Rainbow": always(RAINBOW),
  "Rare Secret": always(GOLD_SWSH),
  "Radiant Rare": always(make({ material: "crosshatch", where: [0.45, 1, 0], subject: 1.6, relief: "subject", pitch: 0.7, depth: 0.26, grain: 0.55, tint: 1, dim: 0.34, strength: 1.1, glitter: 0.25, gloss: 0.08, rough: 0.13 })),
  "Amazing Rare": always(make({ material: "wash", where: [1, 1, 0], subject: 0.35, relief: "leather", pitch: 0.7, depth: 0.24, glitter: 0.4, grain: 0.4, gloss: 0.06, rough: 0.17, tune: [26, 0, 0, 1] })),

  "Trainer Gallery": always(GALLERY),
  "Trainer Gallery V": always(make({ ...ALT_ART, depth: 0.16, lift: 0.05, where: [1, 1, 0.5] })),
  "Trainer Gallery VMAX": always(make({ ...ALT_ART, depth: 0.16, lift: 0.05, where: [1, 1, 0.5] })),
  "Trainer Gallery Supporter": always(FULL_ART),
  "Trainer Gallery Gold": always(GOLD_SWSH),
  "Galarian Gallery": always(GALLERY),
  "Galarian Gallery V": always(ALT_ART),
  "Galarian Gallery VSTAR": always(ALT_ART),
  "Galarian Gallery VMAX": always(ALT_ART),
  "Galarian Gallery Supporter": always(FULL_ART),
  "Galarian Gallery Gold": always(make({ ...GOLD_SWSH, relief: "contour", depth: 0.2, glitter: 1 })),
  "Shiny Vault": always(SHINY_VAULT),
  "Shiny Vault V": always(SHINY_FULL),
  "Shiny Vault VMAX": always(SHINY_FULL),
  "Shiny Vault Gold": always(GOLD_SWSH),

  // Classic Collection: podle toho, kde měla fólii původní karta
  "Classic Collection": (card) => {
    if (PREFIX(card.id) === "me55c") return make({ material: "stardust", where: [1, 0, 1], subject: 0.45, relief: "contour", pitch: 0.6, depth: 0.12, tint: 0.55, strength: 2.6, golden: true }); // ověřená jen Lugia
    return make({ ...CONFETTI, where: fullReprint(card) ? FACE : WINDOW });
  },

  "Holo Rare": (_card, era) =>
    era === "base"
      ? make({ material: "starlight", where: WINDOW, subject: 0.1, tint: 0.45, dim: 0.22, lift: 0.03, gloss: 0.1, strength: 2.2 })
      : make({ material: "starburst", where: WINDOW, subject: 0.12, tint: 0.7, grain: 0.2, strength: 1.5, lift: 0.08 }),
  "Rare Holo EX": always(COLUMNS),
  "Rare BREAK": always(make({ material: "prism", where: [1, 1, 0.35], subject: 0.25, tint: 0.65, dim: 0.02, strength: 1.15, gloss: 0.15, rough: 0.05 })),
  "Retro Secret Rare": always(make({ material: "starburst", where: WINDOW, subject: 0.2, tint: 0.7, grain: 0.2, strength: 1.5, lift: 0.08 })), // odhad: hvězdy jako Holo Rare
};

/** Rarita, kterou aplikace nezná: hladké vodorovné pruhy v okně. */
const UNKNOWN = MIRAGE;

function reverseOf(card: Card, variant: Exclude<Variant, "normal">, era: Era): Finish {
  const set = PREFIX(card.id);
  if (variant !== "reverse") {
    // Prismatic Evolutions: duha i přes obrázek a jemný reliéf. Jinde plochý kov s jedním míčkem.
    if (set === "sv8pt5") return variant === "pokeball" ? BALL_MOSAIC : make({ ...BALL_MOSAIC, stamp: "masterball-mosaic" });
    return make({ ...REVERSE, stamp: variant === "pokeball" ? "ball" : "masterball" });
  }
  // Base Set reverse nemá, Evolutions má čistou fólii se svislými sloupci
  if (era === "base" || era === "xy") return make({ ...COLUMNS, where: BODY });
  if (era === "swsh") return make({ ...REVERSE, stamp: "arrows" });
  // Ascended Heroes: symbol energie (sada má i míčky, hra je nerozlišuje), trenéři čistý kov
  if (set === "me2pt5" && card.supertype === "Pokémon") return make({ ...REVERSE, stamp: "energy" });
  if (era === "mega") return make({ ...REVERSE, stamp: undefined, tune: [0.16, 0, 0, 0] });
  // Ancient a Future Pokémoni mají reverse bez vzoru
  if (card.subtypes.some((s) => s === "Ancient" || s === "Future")) return make({ ...REVERSE, stamp: undefined });
  return REVERSE;
}

/** Povrch karty v daném provedení. */
export function finishOf(card: Card, variant: Variant): Finish {
  const era = eraOf(card.id);
  if (variant !== "normal") return reverseOf(card, variant, era);
  return (BY_RARITY[card.rarity] ?? always(UNKNOWN))(card, era);
}

/** Má karta fólii? (Bez ní stačí obyčejný obrázek, v mřížce i na balíku.) */
export const hasFoil = (finish: Finish) => finish.material !== "paper";

// --- Kde je na kartě ilustrace ----------------------------------------------------------------
// Změřeno na obrázcích karet: rámeček mají karty jedné éry stejný, liší se jen ilustrace.

export interface Layout {
  /** Okno ilustrace; null = ilustrace přes celou kartu. */
  window: Rect | null;
  /** Medailon předchozí evoluce, který do okna zasahuje: střed (zlomky obrázku) a poloměr v mm. */
  badge?: readonly [x: number, y: number, r: number];
  /** Pás „Evolves from“, který u vyšších evolucí ukrajuje horní okraj okna: pravý konec a výška. */
  tab?: readonly [x: number, y: number];
  /** Výroční sady mají přes dolní roh okna logo (Pikachu). */
  logo?: boolean;
}

const FULL_FACE =
  /^(Double Rare|Ultra Rare|Illustration Rare|Special Illustration Rare|Hyper Rare|Mega .*|Futuristic Rare|Black White Rare|Shiny Ultra Rare|Rare Holo (V|VMAX|VSTAR|EX)|Rare Ultra|Alternate Art.*|Rare Rainbow|Rare Secret|Rare BREAK|Trainer Gallery.*|Galarian Gallery.*|Shiny Vault (V|VMAX|Gold))$/;

const OLD_TRAINER_WINDOW: Rect = [0.104, 0.235, 0.906, 0.555];
/** Reprinty trenérů v rámečku z Base Setu. */
const OLD_TRAINERS = new Set(["cel25c-15_A2", "cel25c-73_A", "me55c-18"]);
/** Reprinty s ilustrací přes celou kartu, které se podle jména nepoznají: Reshiram, Zekrom, N. */
const FULL_REPRINTS = new Set(["cel25c-113_A", "cel25c-114_A", "me55c-101"]);
const fullReprint = (card: Card) => FULL_REPRINTS.has(card.id) || /(\bex\b|-EX|-GX|★|LV\.X|LEGEND| V$|VMAX|VSTAR|BREAK)/.test(card.name);

export function layoutOf(card: Card): Layout {
  const logo = /^(cel25|me55)/.test(card.id) && !/Illustration|Futuristic|Rare (Ultra|Secret)|Holo V/.test(card.rarity);
  return logo ? { ...frameOf(card), logo } : frameOf(card);
}

function frameOf(card: Card): Layout {
  if (FULL_FACE.test(card.rarity)) return { window: null };
  const era = eraOf(card.id);
  const pokemon = card.supertype === "Pokémon";
  // reprinty mají rámečky různých ér: okno je nejčastější poloha, okraje se rozplynou v kresbě
  if (card.rarity === "Classic Collection") {
    if (fullReprint(card)) return { window: null };
    return { window: OLD_TRAINERS.has(card.id) ? OLD_TRAINER_WINDOW : [0.118, 0.13, 0.88, 0.505] };
  }
  // staré základní energie okno nemají, kresba je přes celou kartu
  if ((era === "base" || era === "xy") && card.supertype === "Energy" && card.subtypes.includes("Basic")) return { window: null };
  if (era === "base") return { window: pokemon ? [0.108, 0.119, 0.894, 0.518] : OLD_TRAINER_WINDOW };
  if (era === "xy") return { window: pokemon ? [0.113, 0.143, 0.881, 0.527] : [0.098, 0.234, 0.902, 0.558] };
  if (card.supertype === "Energy") return { window: [0.041, 0.137, 0.958, era === "swsh" ? 0.647 : 0.638] };
  if (!pokemon) return { window: [0.082, 0.143, 0.918, 0.515] };
  const evolved = card.subtypes.some((s) => s.startsWith("Stage"));
  const window: Rect = PREFIX(card.id) === "cel25" ? [0.086, 0.099, 0.921, 0.474] : [0.082, 0.099, 0.918, 0.471];
  if (!evolved) return { window };
  return era === "swsh" ? { window, badge: [0.094, 0.119, 3.6], tab: [0.52, 0.116] } : { window, badge: [0.106, 0.122, 4.7], tab: [0.62, 0.115] };
}
