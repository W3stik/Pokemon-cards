// Složení balíčků a šance na tah jednotlivých rarit.
//
// The Pokémon Company šance oficiálně nezveřejňuje. Čísla níže pocházejí
// z měření TCGplayer Authentication Center (tisíce otevřených balíčků) a tam,
// kde chybí, z komunitních sčítání. Každá sada má u sebe uvedené zdroje.
import { t, type Text, tx } from "./i18n";
import type { Variant } from "./types";

export interface RarityInfo {
  /** Pořadí od nejběžnější po nejvzácnější. */
  rank: number;
  /** Zkratka zobrazovaná na kartě v albu. */
  short: string;
  /** Barva rarity v rozhraní. */
  color: string;
  /** Typ lesku při zobrazení karty. */
  shine: "none" | "holo" | "ex" | "cosmos" | "illus" | "etched" | "sir" | "gold" | "neon" | "dark";
  /** Zda jde o „hit“, který si zaslouží zvláštní animaci při odhalení. */
  hit: boolean;
}

export const RARITIES: Record<string, RarityInfo> = {
  Common: { rank: 0, short: "C", color: "#9aa3ad", shine: "none", hit: false },
  Uncommon: { rank: 1, short: "U", color: "#5fb3a1", shine: "none", hit: false },
  Rare: { rank: 2, short: "R", color: "#e6c84f", shine: "holo", hit: false },
  "Pikachu Rare": { rank: 3, short: "PR", color: "#ffd84a", shine: "holo", hit: false },
  "Double Rare": { rank: 4, short: "RR", color: "#f0a33a", shine: "ex", hit: true },
  "Classic Collection": { rank: 5, short: "CC", color: "#c48af0", shine: "cosmos", hit: true },
  "Illustration Rare": { rank: 6, short: "IR", color: "#55c1f2", shine: "illus", hit: true },
  "Ultra Rare": { rank: 7, short: "UR", color: "#c9d4e0", shine: "etched", hit: true },
  "Mega Attack Rare": { rank: 7, short: "MAR", color: "#ff6fa8", shine: "etched", hit: true },
  "Special Illustration Rare": { rank: 8, short: "SIR", color: "#ff7ad9", shine: "sir", hit: true },
  "Hyper Rare": { rank: 9, short: "HR", color: "#ffcf3f", shine: "gold", hit: true },
  "Mega Hyper Rare": { rank: 9, short: "MHR", color: "#ffcf3f", shine: "gold", hit: true },
  "Futuristic Rare": { rank: 9, short: "FR", color: "#7df9ff", shine: "neon", hit: true },
  "Black White Rare": { rank: 10, short: "BWR", color: "#f4f4f4", shine: "dark", hit: true },
  // Scarlet & Violet
  "ACE SPEC Rare": { rank: 5, short: "ACE", color: "#ff5fb2", shine: "etched", hit: true },
  "Shiny Rare": { rank: 3, short: "SR", color: "#b8a6ff", shine: "illus", hit: false },
  "Shiny Ultra Rare": { rank: 7, short: "SUR", color: "#d9b8ff", shine: "etched", hit: true },
  // Sword & Shield (Evolving Skies)
  "Rare Holo": { rank: 2, short: "RH", color: "#e6c84f", shine: "holo", hit: false },
  "Rare Holo V": { rank: 4, short: "V", color: "#7fb2ff", shine: "ex", hit: true },
  "Rare Holo VMAX": { rank: 5, short: "VMAX", color: "#ff7a7a", shine: "ex", hit: true },
  "Rare Ultra": { rank: 6, short: "FA", color: "#c9d4e0", shine: "etched", hit: true },
  "Alternate Art": { rank: 7, short: "AA", color: "#5fe0c0", shine: "illus", hit: true },
  "Rare Rainbow": { rank: 8, short: "RR+", color: "#ff9ef0", shine: "sir", hit: true },
  "Alternate Art VMAX": { rank: 9, short: "AA+", color: "#3ff0d0", shine: "sir", hit: true },
  "Rare Secret": { rank: 9, short: "SEC", color: "#ffcf3f", shine: "gold", hit: true },
  "Rare Holo VSTAR": { rank: 5, short: "VSTAR", color: "#ffe08a", shine: "ex", hit: true },
  "Radiant Rare": { rank: 5, short: "RAD", color: "#ffb35c", shine: "cosmos", hit: true },
  "Amazing Rare": { rank: 5, short: "AR", color: "#ff8fd0", shine: "cosmos", hit: true },
  // Podsady Sword & Shield: vlastní rarity (scripts/fetch-data.mjs), protože padají místo
  // reverse holo a jinak často než V, VMAX… hlavní sady. Rank podle toho, jak vzácně padají.
  "Trainer Gallery": { rank: 5, short: "TG", color: "#7fd8c8", shine: "illus", hit: true },
  "Trainer Gallery V": { rank: 6, short: "TG V", color: "#7fb2ff", shine: "etched", hit: true },
  "Trainer Gallery VMAX": { rank: 7, short: "TG VMX", color: "#ff7a7a", shine: "etched", hit: true },
  "Trainer Gallery Supporter": { rank: 7, short: "TG FA", color: "#c9d4e0", shine: "etched", hit: true },
  "Trainer Gallery Gold": { rank: 9, short: "TG SEC", color: "#ffcf3f", shine: "gold", hit: true },
  "Galarian Gallery": { rank: 4, short: "GG", color: "#8fe0b0", shine: "illus", hit: true },
  "Galarian Gallery V": { rank: 6, short: "GG V", color: "#7fb2ff", shine: "etched", hit: true },
  "Galarian Gallery VSTAR": { rank: 7, short: "GG VST", color: "#ffe08a", shine: "sir", hit: true },
  "Galarian Gallery VMAX": { rank: 8, short: "GG VMX", color: "#ff7a7a", shine: "sir", hit: true },
  "Galarian Gallery Supporter": { rank: 7, short: "GG FA", color: "#c9d4e0", shine: "etched", hit: true },
  "Galarian Gallery Gold": { rank: 9, short: "GG SEC", color: "#ffcf3f", shine: "gold", hit: true },
  "Shiny Vault": { rank: 4, short: "SV", color: "#b8a6ff", shine: "illus", hit: true },
  "Shiny Vault V": { rank: 6, short: "SV V", color: "#d9b8ff", shine: "etched", hit: true },
  "Shiny Vault VMAX": { rank: 7, short: "SV VMX", color: "#ff9ef0", shine: "etched", hit: true },
  "Shiny Vault Gold": { rank: 9, short: "SV SEC", color: "#ffcf3f", shine: "gold", hit: true },
  // Starší éry. „Holo Rare“ je holo karta tam, kde je to opravdový zásah (Base Set 1:3,
  // Evolutions 1:10), na rozdíl od „Rare Holo“ v éře Sword & Shield. Rank 5 dá odhalení se
  // září jako u Double Rare, ale náznak na obalu ani souhrn měřáku štěstí (od ranku 6) nemění:
  // u karty v každém třetím balíčku by ztratily smysl.
  "Basic Energy": { rank: 0, short: "E", color: "#8f98a3", shine: "none", hit: false },
  "Holo Rare": { rank: 5, short: "HOLO", color: "#f2d25c", shine: "cosmos", hit: true },
  "Rare Holo EX": { rank: 4, short: "EX", color: "#7fb2ff", shine: "ex", hit: true },
  "Rare BREAK": { rank: 5, short: "BREAK", color: "#e8b93c", shine: "gold", hit: true },
  "Retro Secret Rare": { rank: 5, short: "RET", color: "#ff9d6e", shine: "cosmos", hit: true },
};

export const rarityInfo = (rarity: string): RarityInfo =>
  RARITIES[rarity] ?? { rank: 2, short: "?", color: "#888", shine: "holo", hit: false };

export const VARIANT_LABEL: Record<Variant, string> = {
  normal: t.variant.normal,
  reverse: "Reverse holo",
  pokeball: "Poké Ball holo",
  masterball: "Master Ball holo",
};

/** Výsledek, který může padnout ve slotu: rarita (nebo skupina rarit) a provedení. */
export interface Outcome {
  rarities: string[];
  variant: Variant;
  /** Pravděpodobnost na balíček (0–1). U výchozího výsledku se neuvádí. */
  p?: number;
}

export interface Slot {
  label: string;
  /** Kolik karet z tohoto slotu v balíčku je. */
  count: number;
  /** Vzácné výsledky, losují se postupně podle pravděpodobnosti. */
  hits: Outcome[];
  /** Co padne, když nepadne žádný vzácný výsledek. */
  base: Outcome;
}

export interface Source {
  label: string;
  url: string;
}

/** Vzácný balíček, ve kterém je každá karta „hit“ (místo běžného složení). */
export interface GodPack {
  /** Pravděpodobnost na balíček (0–1). */
  p: number;
  slots: Slot[];
}

export interface PackProfile {
  /** Barvy obalu balíčku. */
  colors: [string, string];
  slots: Slot[];
  godPack?: GodPack;
  /**
   * Relativní váha konkrétních karet (id → váha), když karty téže rarity nepadají stejně často.
   * Karta bez váhy má 1; bez `weights` je šance v raritě pro všechny stejná.
   */
  weights?: Record<string, number>;
  /**
   * Na čem šance stojí, když to není měření: odhad podle jiných sad, nebo tradičně uváděné
   * hodnoty. Obchod i měřák štěstí to u takové sady vypisují.
   */
  basis?: "estimate" | "traditional";
  /** false = sada se neprodávala v booster boxech po 36 (obchod nenabízí „Box 36“). */
  box?: boolean;
  /** Poznámka k šancím v obou jazycích (zobrazí se v okně „Šance a zdroje“). */
  note?: Text;
  sources: Source[];
}

const REVERSE_POOL = ["Common", "Uncommon", "Rare"];

const commons = (count: number): Slot => ({
  label: "Common",
  count,
  hits: [],
  base: { rarities: ["Common"], variant: "normal" },
});

const uncommons = (count: number): Slot => ({
  label: "Uncommon",
  count,
  hits: [],
  base: { rarities: ["Uncommon"], variant: "normal" },
});

/** Slot s pevnou raritou (bez losování vzácnějších výsledků), např. v god packu. */
const fixedSlot = (label: string, count: number, rarities: string[]): Slot => ({
  label,
  count,
  hits: [],
  base: { rarities, variant: "normal" },
});

/** Skupina stejně častých karet se společnou šancí `p` (pro PackProfile.weights). */
const weightGroup = (p: number, ids: string[]): Record<string, number> => Object.fromEntries(ids.map((id) => [id, p / ids.length]));

const reverse = (label = "Reverse holo"): Slot => ({
  label,
  count: 1,
  hits: [],
  base: { rarities: REVERSE_POOL, variant: "reverse" },
});

interface StandardRates {
  doubleRare: number;
  ultraRare: number;
  illustrationRare: number;
  specialIllustrationRare: number;
  /** Zlatá karta: Hyper Rare (Scarlet & Violet) nebo Mega Hyper Rare (Mega Evolution). */
  gold: number;
  goldRarity: "Hyper Rare" | "Mega Hyper Rare";
  megaAttackRare?: number;
  /** ACE SPEC Rare (od Temporal Forces) místo prvního reverse holo. */
  aceSpec?: number;
}

/**
 * Standardní balíček éry Scarlet & Violet a Mega Evolution:
 * 4 Common, 3 Uncommon, 2 reverse holo (druhý z nich může být IR/SIR/zlatá)
 * a 1 Rare slot (Rare, Double Rare, Ultra Rare…). Plus Basic Energy a kód,
 * které se nesbírají.
 */
const standardSlots = (r: StandardRates): Slot[] => [
  commons(4),
  uncommons(3),
  r.aceSpec
    ? {
        label: "Reverse holo / ACE SPEC",
        count: 1,
        hits: [{ rarities: ["ACE SPEC Rare"], variant: "normal", p: r.aceSpec }],
        base: { rarities: REVERSE_POOL, variant: "reverse" },
      }
    : reverse(),
  {
    label: "Reverse holo / Illustration",
    count: 1,
    hits: [
      { rarities: [r.goldRarity], variant: "normal", p: r.gold },
      { rarities: ["Special Illustration Rare"], variant: "normal", p: r.specialIllustrationRare },
      { rarities: ["Illustration Rare"], variant: "normal", p: r.illustrationRare },
    ],
    base: { rarities: REVERSE_POOL, variant: "reverse" },
  },
  {
    label: "Rare",
    count: 1,
    hits: [
      ...(r.megaAttackRare
        ? [{ rarities: ["Mega Attack Rare"], variant: "normal" as const, p: r.megaAttackRare }]
        : []),
      { rarities: ["Ultra Rare"], variant: "normal", p: r.ultraRare },
      { rarities: ["Double Rare"], variant: "normal", p: r.doubleRare },
    ],
    base: { rarities: ["Rare"], variant: "normal" },
  },
];

const TCGPLAYER = "https://www.tcgplayer.com/content/article/";

/** Mega Evolution sady s „klasickými“ šancemi naměřenými TCGplayer (ME1, PFL, POR, CRI, PBL). */
const megaEvolutionRates = (overrides: Partial<StandardRates> = {}): StandardRates => ({
  doubleRare: 0.2077,
  ultraRare: 0.0806,
  illustrationRare: 0.1097,
  specialIllustrationRare: 0.0125,
  gold: 0.0008,
  goldRarity: "Mega Hyper Rare",
  ...overrides,
});

/** Standardní sada Scarlet & Violet (zlatá karta = Hyper Rare). */
const svRates = (r: Omit<StandardRates, "goldRarity">): StandardRates => ({ ...r, goldRarity: "Hyper Rare" });
const tcgtalk = (slug: string, name: string): Source => ({
  label: `TCGTalk – ${name} pull rates (${t.odds.communityData})`,
  url: `https://tcgtalk.com/guides/${slug}-pack-opening-value-guide`,
});

const SIM_WIKI = "https://github.com/Pepper0ni/TTS-PTCG-Pack-Simulator/wiki/Pull-rate-and-card-order-Information";
/** Souhrn měření (TCGplayer a hromadné otevírání na YouTube) s počty balíčků u každé sady. */
const simWiki = (packs: string): Source => ({
  label: tx({
    cs: `Pack Simulator wiki – souhrn měření (${packs} balíčků)`,
    en: `Pack Simulator wiki – collected measurements (${packs.replace(/\u00a0/g, ",")} packs)`,
  }),
  url: SIM_WIKI,
});
const ELITE_FOURUM: Source = { label: "Elite Fourum – pull rates in Sun & Moon / Sword & Shield sets", url: "https://www.elitefourum.com/t/pull-rates-in-sun-moon-sword-shield-sets/25220" };
const ELITE_FOURUM_TCGP: Source = { label: "Elite Fourum – Lost Origin, Silver Tempest, Fusion Strike (data TCGplayer)", url: "https://www.elitefourum.com/t/lost-origin-silver-tempest-fusion-strike-and-more-pull-rates/38824" };

const outcome = (rarities: string | string[], p: number): Outcome => ({ rarities: [rarities].flat(), variant: "normal", p });

/** Podíl balíčků Sword & Shield, kde je ve vzácném slotu aspoň holo (bílý kód v balíčku). */
const SWSH_HOLO_OR_BETTER = 0.4;

/**
 * Balíček éry Sword & Shield: 5 Common, 3 Uncommon, reverse holo (místo něj karty podsad
 * a Radiant / Amazing Rare) a vzácný slot. Základní energie se nesbírá. Obyčejná holo karta
 * se zvlášť neměří: je to zbytek do 40 % balíčků s bílým kódem.
 */
const swshSlots = (rare: Outcome[], inReverse: Outcome[] = [], reverseLabel = "Reverse holo"): Slot[] => [
  commons(5),
  uncommons(3),
  {
    label: reverseLabel,
    count: 1,
    hits: inReverse,
    base: { rarities: ["Common", "Uncommon", "Rare", "Rare Holo"], variant: "reverse" },
  },
  {
    label: "Rare",
    count: 1,
    hits: [...rare, outcome("Rare Holo", SWSH_HOLO_OR_BETTER - rare.reduce((n, o) => n + (o.p ?? 0), 0))],
    base: { rarities: ["Rare"], variant: "normal" },
  },
];

const blackWhite = (colors: [string, string]): PackProfile => ({
  colors,
  slots: [
    commons(4),
    uncommons(3),
    {
      label: "Reverse / Poké Ball",
      count: 1,
      hits: [{ rarities: REVERSE_POOL, variant: "pokeball", p: 1 / 3 }],
      base: { rarities: REVERSE_POOL, variant: "reverse" },
    },
    {
      label: "Reverse / Master Ball / Illustration",
      count: 1,
      hits: [
        // dvě karty (Victini + Zekrom ex / Reshiram ex), každá zhruba 1:1800
        { rarities: ["Black White Rare"], variant: "normal", p: 2 / 1789 },
        { rarities: ["Special Illustration Rare"], variant: "normal", p: 1 / 80 },
        { rarities: ["Illustration Rare"], variant: "normal", p: 0.1639 },
        { rarities: REVERSE_POOL, variant: "masterball", p: 1 / 19 },
      ],
      base: { rarities: REVERSE_POOL, variant: "reverse" },
    },
    {
      label: "Rare",
      count: 1,
      hits: [
        { rarities: ["Ultra Rare"], variant: "normal", p: 1 / 17 },
        { rarities: ["Double Rare"], variant: "normal", p: 0.2111 },
      ],
      base: { rarities: ["Rare"], variant: "normal" },
    },
  ],
  note: {
    cs: "Black White Rare jsou v sadě dvě (Victini a Zekrom ex / Reshiram ex). Ve vzorku TCGplayer (700+ balíčků) nepadla ani jednou; šance zhruba 1:1800 na každou z nich je komunitní odhad (Pack Magik uvádí u Victini 1:1000). Poké Ball vzor ~1:3, Master Ball vzor ~1:19.",
    en: "There are two Black White Rares in the set (Victini and Zekrom ex / Reshiram ex). Neither turned up in TCGplayer's sample (700+ packs); odds of roughly 1:1800 for each are a community estimate (Pack Magik puts Victini at 1:1000). Poké Ball pattern ~1:3, Master Ball pattern ~1:19.",
  },
  sources: [
    { label: "Deltia's Gaming – Black Bolt / White Flare Pull Rates (data TCGplayer)", url: "https://deltiasgaming.com/?p=299238" },
    { label: "CardCodex – Black Bolt / White Flare pull rates", url: "https://cardcodex.com/blog/black-bolt-white-flare-pull-rates/" },
    { label: "TCGTalk – Black Bolt value guide", url: "https://tcgtalk.com/guides/black-bolt-pack-opening-value-guide" },
    { label: "Bulbapedia – Victini (Black Bolt 171), Black White Rare", url: "https://bulbapedia.bulbagarden.net/wiki/Victini_(Black_Bolt_171)" },
  ],
});

export const PACKS: Record<string, PackProfile> = {
  me6: {
    colors: ["#0b2f2a", "#35d08a"],
    slots: standardSlots(megaEvolutionRates()),
    basis: "estimate",
    note: {
      cs: "Delta Reign vyšla v listopadu 2026 a větší měření zatím není. Použity jsou průměrné šance předchozích sad Mega Evolution; vzorek 252 balíčků (TCGTalk) jim zhruba odpovídá, na SIR a Mega Hyper Rare je ale moc malý.",
      en: "Delta Reign came out in November 2026 and there's no large measurement yet. The average odds of the earlier Mega Evolution sets are used; a sample of 252 packs (TCGTalk) roughly agrees, but it's too small for SIR and Mega Hyper Rare.",
    },
    sources: [
      { label: tx({ cs: "TCGTalk – Delta Reign pull rates (252 balíčků)", en: "TCGTalk – Delta Reign pull rates (252 packs)" }), url: "https://tcgtalk.com/guides/delta-reign-pull-rates" },
      { label: "TCGplayer – Phantasmal Flames Pull Rates", url: `${TCGPLAYER}Pok%C3%A9mon-TCG-Phantasmal-Flames-Pull-Rates/9abae60d-b7fb-448f-874e-176f78d6a6ca/` },
    ],
  },
  sv10: {
    colors: ["#1b1b2f", "#b3122e"],
    slots: standardSlots({
      doubleRare: 0.2,
      ultraRare: 1 / 16,
      illustrationRare: 1 / 12,
      specialIllustrationRare: 1 / 94,
      gold: 1 / 149,
      goldRarity: "Hyper Rare",
    }),
    note: {
      cs: "Zdroje se u Destined Rivals rozcházejí (SIR 1:83–1:100). Použity hodnoty z 8 000+ balíčků TCGplayer, jak je cituje Deltia's Gaming.",
      en: "Sources disagree for Destined Rivals (SIR 1:83–1:100). Values from 8,000+ TCGplayer packs are used, as cited by Deltia's Gaming.",
    },
    sources: [
      { label: "Deltia's Gaming – Destined Rivals Pull Rates (data TCGplayer)", url: "https://deltiasgaming.com/?p=249103" },
      { label: "TCGTalk – Destined Rivals value guide", url: "https://tcgtalk.com/guides/destined-rivals-pack-opening-value-guide" },
      { label: "TCG Watchtower – Destined Rivals", url: "https://tcgwatchtower.com/pokemon/sets/scarlet-violet/destined-rivals/cards" },
    ],
  },
  zsv10pt5: blackWhite(["#0d0d0d", "#3a3f4a"]),
  rsv10pt5: blackWhite(["#f4f1ea", "#c9a86a"]),
  me1: {
    colors: ["#1f3c88", "#6fd3ff"],
    slots: standardSlots(
      megaEvolutionRates({ doubleRare: 0.2, ultraRare: 1 / 12, illustrationRare: 0.1089, specialIllustrationRare: 0.0099, gold: 1 / 1260 }),
    ),
    sources: [
      { label: "TCGplayer – Mega Evolution Pull Rates", url: `${TCGPLAYER}Pok%C3%A9mon-TCG-Mega-Evolution-Pull-Rates/40cbeedc-21ce-473b-aef1-74e3969d9f91/` },
      { label: "Screen Rant – Mega Hyper Rare odds", url: "https://screenrant.com/pokemon-mega-evolution-cards-pull-rates-rarest-ever/" },
    ],
  },
  me2: {
    colors: ["#2a0b0b", "#ff5a1f"],
    slots: standardSlots(megaEvolutionRates()),
    sources: [
      { label: "TCGplayer – Phantasmal Flames Pull Rates", url: `${TCGPLAYER}Pok%C3%A9mon-TCG-Phantasmal-Flames-Pull-Rates/9abae60d-b7fb-448f-874e-176f78d6a6ca/` },
    ],
  },
  me2pt5: {
    colors: ["#2b1650", "#f2c14e"],
    slots: standardSlots({
      doubleRare: 0.2,
      ultraRare: 1 / 21,
      megaAttackRare: 1 / 29,
      illustrationRare: 1 / 9,
      specialIllustrationRare: 1 / 70,
      gold: 1 / 540,
      goldRarity: "Mega Hyper Rare",
    }),
    // God pack: oficiálně nepotvrzený, sběratelé ho natočili; komunitní odhad je 1:1500–1:4000,
    // ve hře je schválně častější (1:500). Přesné složení nikde uvedené není, toto je návrh:
    // 4× IR, 3× full art (Ultra / Mega Attack Rare), 2× SIR a na konci SIR, nebo 1:10 Mega Hyper Rare.
    godPack: {
      p: 1 / 500,
      slots: [
        fixedSlot("Illustration Rare", 4, ["Illustration Rare"]),
        fixedSlot("Ultra Rare / Mega Attack Rare", 3, ["Ultra Rare", "Mega Attack Rare"]),
        fixedSlot("Special Illustration Rare", 2, ["Special Illustration Rare"]),
        {
          label: "Special Illustration Rare / Mega Hyper Rare",
          count: 1,
          hits: [{ rarities: ["Mega Hyper Rare"], variant: "normal", p: 1 / 10 }],
          base: { rarities: ["Special Illustration Rare"], variant: "normal" },
        },
      ],
    },
    note: {
      cs: "Mega Attack Rare zabírají místo Ultra Rare, proto jsou Ultra Rare vzácnější (1:21). God pack (10 karet, všechny vzácné: 4× IR, 3× full art, 2–3× SIR, případně Mega Hyper Rare) oficiálně potvrzený není; sběratelé ho odhadují na 1:1500–1:4000, ve hře padá častěji (1:500) a jeho složení je odhad.",
      en: "Mega Attack Rares take the Ultra Rare slot, so Ultra Rares are rarer (1:21). The god pack (10 cards, all hits: 4× IR, 3× full art, 2–3× SIR, possibly a Mega Hyper Rare) isn't officially confirmed; collectors estimate 1:1500–1:4000. In this game it drops more often (1:500) and its contents are an estimate.",
    },
    sources: [
      { label: "TCGplayer – Ascended Heroes Pull Rates", url: `${TCGPLAYER}Pok%C3%A9mon-TCG-Ascended-Heroes-Pull-Rates/60143d94-88a7-42ce-8e73-babd7b3fabd6/` },
      { label: "PokeBeach – Ascended Heroes pull rates", url: "https://www.pokebeach.com/2026/02/ascended-heroes-pull-rates-finally-determined-better-than-usual" },
      { label: "CardCodex – Ascended Heroes pull rates", url: "https://cardcodex.com/blog/ascended-heroes-pull-rates-explained/" },
      { label: "TCGTalk – Ascended Heroes pull rates & god pack", url: "https://tcgtalk.com/guides/ascended-heroes-pull-rates-god-pack" },
    ],
  },
  me3: {
    colors: ["#0f3b2e", "#7ee0b5"],
    slots: standardSlots(megaEvolutionRates({ ultraRare: 1 / 12, illustrationRare: 1 / 9, gold: 1 / 1786 })),
    note: {
      cs: "TCGplayer měl u Perfect Order menší vzorek; šance odpovídají předchozím sadám Mega Evolution.",
      en: "TCGplayer's sample for Perfect Order was smaller; the odds match the earlier Mega Evolution sets.",
    },
    sources: [
      { label: "TCGplayer – Perfect Order Pull Rates", url: `${TCGPLAYER}Pok%C3%A9mon-TCG-Perfect-Order-Pull-Rates/73148119-ebcb-40b7-84b6-52b3a6d0c631/` },
    ],
  },
  me4: {
    colors: ["#06263d", "#3fb6e8"],
    slots: standardSlots(megaEvolutionRates({ doubleRare: 0.2, illustrationRare: 0.11, specialIllustrationRare: 1 / 83, gold: 1 / 1000 })),
    note: {
      cs: "U Chaos Rising zatím není článek TCGplayer. Double Rare a IR podle vzorku 5 000+ balíčků (Cardlines), SIR a MHR jsou komunitní odhady.",
      en: "There's no TCGplayer article for Chaos Rising yet. Double Rare and IR are based on a sample of 5,000+ packs (Cardlines); SIR and MHR are community estimates.",
    },
    sources: [
      { label: "Cardlines – Chaos Rising pull rates", url: "https://cardlines.com/chaos-rising-one-after-release-pull-rates-prices-and-what-to-buy/" },
      { label: "TCGTalk – Chaos Rising pull rates", url: "https://tcgtalk.com/guides/chaos-rising-pull-rates" },
      { label: "ComicBook – Chaos Rising estimates", url: "https://comicbook.com/gaming/feature/pokemon-tcg-chaos-rising-pull-rates-ex-illustration-rares-estimates/" },
    ],
  },
  me5: {
    colors: ["#09070f", "#6b3fa0"],
    slots: standardSlots(megaEvolutionRates({ doubleRare: 0.2102, ultraRare: 0.083, illustrationRare: 0.1101, gold: 0.0009 })),
    sources: [
      { label: "TCGplayer – Pitch Black Pull Rates", url: `${TCGPLAYER}Pok%C3%A9mon-TCG-Pitch-Black-Pull-Rates/069a5fda-2d1f-44a1-97de-b6dcdc5abfb8/` },
    ],
  },
  me55: {
    colors: ["#c8102e", "#ffd400"],
    slots: [
      {
        label: "Common (foil)",
        count: 2,
        hits: [],
        base: { rarities: ["Common"], variant: "normal" },
      },
      {
        label: "Rare",
        count: 1,
        hits: [
          { rarities: ["Classic Collection"], variant: "normal", p: 1 / 10.5 },
          { rarities: ["Double Rare"], variant: "normal", p: 1 / 4.4 },
        ],
        base: { rarities: ["Rare"], variant: "normal" },
      },
      {
        label: "Illustration",
        count: 1,
        hits: [
          { rarities: ["Futuristic Rare"], variant: "normal", p: 1 / 120 },
          { rarities: ["Special Illustration Rare"], variant: "normal", p: 1 / 19.8 },
          { rarities: ["Illustration Rare"], variant: "normal", p: 1 / 5.6 },
        ],
        base: { rarities: ["Common"], variant: "normal" },
      },
      {
        label: "Pikachu Rare",
        count: 1,
        hits: [],
        base: { rarities: ["Pikachu Rare"], variant: "normal" },
      },
    ],
    note: {
      cs: "Speciální sada: 5 foil karet, poslední je vždy jeden z 30 Pikachu Rare. Futuristic Rare podle 3 000 balíčků TCGplayer, ostatní rarity podle ~800 komunitně zapsaných balíčků.",
      en: "Special set: 5 foil cards, the last one is always one of 30 Pikachu Rares. Futuristic Rare is based on 3,000 TCGplayer packs, the other rarities on ~800 community-logged packs.",
    },
    sources: [
      { label: "TCGplayer – 30th Celebration Pull Rates", url: `${TCGPLAYER}Pok%C3%A9mon-TCG-30th-Celebration-Pull-Rates/587b3657-481a-4ab8-827c-68cd3ab585b0/` },
      { label: "cardprice.com – 30th Celebration measured odds", url: "https://cardprice.com/guides/30th-celebration-pull-rates" },
      { label: "Treasure Vault – 30th Celebration early data", url: "https://treasurevaultau.com/blogs/news/pokemon-tcg-30th-celebration-pull-rates" },
    ],
  },

  // --- Scarlet & Violet ----------------------------------------------------
  sv9: {
    colors: ["#1b2a4a", "#f2a33a"],
    slots: standardSlots(svRates({ doubleRare: 0.2, ultraRare: 1 / 15, illustrationRare: 1 / 12, specialIllustrationRare: 1 / 86, gold: 1 / 137 })),
    sources: [tcgtalk("journey-together", "Journey Together")],
  },
  sv8pt5: {
    colors: ["#2a1648", "#f5a3d6"],
    slots: [
      commons(4),
      uncommons(3),
      {
        label: "Reverse / Poké Ball / ACE SPEC",
        count: 1,
        hits: [
          { rarities: ["ACE SPEC Rare"], variant: "normal", p: 1 / 21 },
          { rarities: REVERSE_POOL, variant: "pokeball", p: 1 / 3 },
        ],
        base: { rarities: REVERSE_POOL, variant: "reverse" },
      },
      {
        label: "Reverse / Master Ball / SIR",
        count: 1,
        hits: [
          { rarities: ["Hyper Rare"], variant: "normal", p: 1 / 180 },
          { rarities: ["Special Illustration Rare"], variant: "normal", p: 1 / 45 },
          { rarities: REVERSE_POOL, variant: "masterball", p: 1 / 20 },
        ],
        base: { rarities: REVERSE_POOL, variant: "reverse" },
      },
      {
        label: "Rare",
        count: 1,
        hits: [
          { rarities: ["Ultra Rare"], variant: "normal", p: 1 / 13 },
          { rarities: ["Double Rare"], variant: "normal", p: 0.18 },
        ],
        base: { rarities: ["Rare"], variant: "normal" },
      },
    ],
    note: {
      cs: "Speciální sada bez Illustration Rare: reverse holo mají vzor Poké Ball (~1:3) nebo Master Ball (~1:20). SIR (32 karet, mezi nimi Eeveelutions) 1:45, Hyper Rare 1:180 – komunitní data, zdroje se rozcházejí (SIR 1:45–1:53).",
      en: "Special set without Illustration Rares: reverse holos have a Poké Ball (~1:3) or Master Ball (~1:20) pattern. SIR (32 cards, including the Eeveelutions) 1:45, Hyper Rare 1:180 – community data, sources disagree (SIR 1:45–1:53).",
    },
    sources: [
      tcgtalk("prismatic-evolutions", "Prismatic Evolutions"),
      {
        label: tx({
          cs: "cardtracker.au – pull rates by set (TCGplayer přes PokeBeach, 1 200 balíčků)",
          en: "cardtracker.au – pull rates by set (TCGplayer via PokeBeach, 1,200 packs)",
        }),
        url: "https://cardtracker.au/insights/guides/pokemon-card-pull-rates" },
    ],
  },
  sv8: {
    colors: ["#2a1f05", "#ffd23f"],
    slots: standardSlots(svRates({ doubleRare: 0.2, ultraRare: 1 / 15, illustrationRare: 1 / 13, specialIllustrationRare: 1 / 87, gold: 1 / 188, aceSpec: 1 / 20 })),
    note: {
      cs: "Double Rare zdroj zvlášť neuvádí, použita hodnota okolních sad (1:5).",
      en: "The source doesn't list Double Rare separately; the value from neighbouring sets (1:5) is used.",
    },
    sources: [tcgtalk("surging-sparks", "Surging Sparks")],
  },
  sv7: {
    colors: ["#14213d", "#7cc6fe"],
    slots: standardSlots(svRates({ doubleRare: 0.2, ultraRare: 1 / 15, illustrationRare: 1 / 13, specialIllustrationRare: 1 / 90, gold: 1 / 137, aceSpec: 1 / 20 })),
    sources: [tcgtalk("stellar-crown", "Stellar Crown")],
  },
  sv6pt5: {
    colors: ["#160d24", "#6d4aa8"],
    slots: standardSlots(svRates({ doubleRare: 0.2, ultraRare: 1 / 15, illustrationRare: 1 / 12, specialIllustrationRare: 1 / 67, gold: 1 / 144, aceSpec: 1 / 20 })),
    note: {
      cs: "Menší speciální sada; šance podle ~1 500 komunitně zapsaných balíčků (SIR se mezi zdroji liší, 1:50–1:67).",
      en: "Smaller special set; odds based on ~1,500 community-logged packs (SIR varies between sources, 1:50–1:67).",
    },
    sources: [tcgtalk("shrouded-fable", "Shrouded Fable")],
  },
  sv6: {
    colors: ["#0f2a1e", "#2fbf71"],
    slots: standardSlots(svRates({ doubleRare: 0.2, ultraRare: 1 / 15, illustrationRare: 1 / 13, specialIllustrationRare: 1 / 86, gold: 1 / 146, aceSpec: 1 / 20 })),
    sources: [tcgtalk("twilight-masquerade", "Twilight Masquerade")],
  },
  sv5: {
    colors: ["#1d1a3a", "#38bdf8"],
    slots: standardSlots(svRates({ doubleRare: 0.21, ultraRare: 1 / 15, illustrationRare: 1 / 13, specialIllustrationRare: 1 / 86, gold: 1 / 139, aceSpec: 1 / 20 })),
    note: {
      cs: "První sada s ACE SPEC Rare (1:20), které nahrazují první reverse holo.",
      en: "The first set with ACE SPEC Rares (1:20), which replace the first reverse holo.",
    },
    sources: [
      tcgtalk("temporal-forces", "Temporal Forces"),
      { label: "Temporal Forces pull rates (data TCGplayer)", url: "https://www.josephwriteranderson.com/blog/temporal-forces-pull-rates" },
    ],
  },
  sv4pt5: {
    colors: ["#1a1030", "#ff9ad5"],
    slots: [
      commons(4),
      uncommons(3),
      { label: "Shiny Rare", count: 1, hits: [], base: { rarities: ["Shiny Rare"], variant: "normal" } },
      {
        label: "Reverse holo / Shiny Ultra Rare / Illustration",
        count: 1,
        hits: [
          { rarities: ["Hyper Rare"], variant: "normal", p: 1 / 62 },
          { rarities: ["Special Illustration Rare"], variant: "normal", p: 1 / 58 },
          { rarities: ["Illustration Rare"], variant: "normal", p: 1 / 14 },
          { rarities: ["Shiny Ultra Rare"], variant: "normal", p: 1 / 13 },
        ],
        base: { rarities: REVERSE_POOL, variant: "reverse" },
      },
      {
        label: "Rare",
        count: 1,
        hits: [
          { rarities: ["Ultra Rare"], variant: "normal", p: 1 / 15 },
          { rarities: ["Double Rare"], variant: "normal", p: 0.34 },
        ],
        base: { rarities: ["Rare"], variant: "normal" },
      },
    ],
    note: {
      cs: "Speciální sada: v každém balíčku je Shiny Rare (místo jednoho reverse holo) ze 120 karet, Shiny Ultra Rare 1:13. Komunitní data (~1 500 balíčků); podle jiných zdrojů je Shiny Rare jen v každém 4. balíčku.",
      en: "Special set: every pack has a Shiny Rare (in place of one reverse holo) from 120 cards, Shiny Ultra Rare 1:13. Community data (~1,500 packs); other sources say only every 4th pack has a Shiny Rare.",
    },
    sources: [
      tcgtalk("paldean-fates", "Paldean Fates"),
      { label: tx({ cs: "PokeBeach – Paldean Fates pull rates (1 500 balíčků)", en: "PokeBeach – Paldean Fates pull rates (1,500 packs)" }), url: "https://www.pokebeach.com/?p=281473" },
    ],
  },
  sv4: {
    colors: ["#1a1424", "#8e44ad"],
    slots: standardSlots(svRates({ doubleRare: 1 / 6, ultraRare: 1 / 15, illustrationRare: 1 / 13, specialIllustrationRare: 1 / 47, gold: 1 / 82 })),
    sources: [tcgtalk("paradox-rift", "Paradox Rift")],
  },
  sv3pt5: {
    colors: ["#0c2340", "#e63946"],
    slots: standardSlots(svRates({ doubleRare: 0.1328, ultraRare: 1 / 16, illustrationRare: 0.085, specialIllustrationRare: 0.0311, gold: 0.0194 })),
    note: {
      cs: "Šance podle měření TCGplayer. Sada má i god packy, ty ve výpočtu nejsou.",
      en: "Odds from TCGplayer measurements. The set also has god packs, which aren't included here.",
    },
    sources: [
      { label: "TCGplayer – Scarlet & Violet—151 Pull Rates", url: `${TCGPLAYER}Pok%C3%A9mon-TCG-Scarlet-Violet%E2%80%94151-Pull-Rates/b237df74-fbb0-40d0-9e13-d69ee6e804d9/` },
    ],
  },
  sv3: {
    colors: ["#120a0a", "#ff6a00"],
    slots: standardSlots(svRates({ doubleRare: 1 / 7, ultraRare: 1 / 15, illustrationRare: 1 / 13, specialIllustrationRare: 1 / 32, gold: 1 / 52 })),
    sources: [tcgtalk("obsidian-flames", "Obsidian Flames")],
  },
  sv2: {
    colors: ["#10261f", "#5bd1a5"],
    slots: standardSlots(svRates({ doubleRare: 1 / 7, ultraRare: 1 / 15, illustrationRare: 1 / 13, specialIllustrationRare: 1 / 32, gold: 1 / 57 })),
    sources: [tcgtalk("paldea-evolved", "Paldea Evolved")],
  },
  sv1: {
    colors: ["#2b0f1f", "#c2185b"],
    slots: standardSlots(svRates({ doubleRare: 0.1354, ultraRare: 0.0648, illustrationRare: 0.0752, specialIllustrationRare: 0.0315, gold: 0.0185 })),
    note: {
      cs: "SIR a Hyper Rare podle měření TCGplayer (8 000+ balíčků), ostatní podle vzorku 1 728 balíčků (Card Shop Live).",
      en: "SIR and Hyper Rare from TCGplayer measurements (8,000+ packs), the rest from a sample of 1,728 packs (Card Shop Live).",
    },
    sources: [
      { label: "TCGplayer – Scarlet & Violet Pull Rates", url: `${TCGPLAYER}Pok%C3%A9mon-TCG-Scarlet-Violet-Pull-Rates/a7702fce-dd64-4a58-beb1-0f871c853215/` },
      { label: "cardtracker.au – pull rates by set", url: "https://cardtracker.au/insights/guides/pokemon-card-pull-rates" },
    ],
  },

  // --- Sword & Shield --------------------------------------------------------
  // Šance „1/x“ jsou ze souhrnu Pack Simulator wiki (největší dostupné vzorky, u každé rarity
  // jiný počet balíčků). Kde má TCGplayer vlastní tabulku, liší se o desetiny procenta.
  swsh12pt5: {
    colors: ["#16243f", "#e8c15a"],
    slots: swshSlots(
      [
        outcome("Rare Secret", 1 / 109.4),
        // Full art trenéři 1:63,4 (5 karet) a texturované energie 1:42,15 (8 karet) mají ve zdroji
        // stejnou raritu; při losování z obou naráz vyjde každá skupina skoro přesně.
        outcome("Rare Ultra", 1 / 63.4 + 1 / 42.15),
        outcome("Rare Holo VMAX", 1 / 39.88),
        outcome("Rare Holo VSTAR", 1 / 26.66),
        outcome("Rare Holo V", 1 / 8.32),
      ],
      [
        outcome("Galarian Gallery Gold", 1 / 122.78),
        outcome("Galarian Gallery VMAX", 1 / 101),
        outcome("Galarian Gallery Supporter", 1 / 34),
        outcome("Galarian Gallery VSTAR", 1 / 34),
        outcome("Galarian Gallery V", 1 / 32.1),
        outcome("Radiant Rare", 1 / 25.1),
        outcome("Galarian Gallery", 1 / 4.62),
      ],
      "Reverse holo / Galarian Gallery / Radiant",
    ),
    box: false,
    note: {
      cs: "Karty Galarian Gallery (GG01–GG70) padají místo reverse holo, dohromady zhruba v každém třetím balíčku. Vzorek se podle rarity liší (634 až 14 120 balíčků), nejméně jisté jsou nejvzácnější karty; Pikachu 160 je podle Card Shop Live (1 000 balíčků) častější, 1:67. Šance na obyčejnou holo kartu je dopočítaná. Sada se neprodávala v booster boxech.",
      en: "Galarian Gallery cards (GG01–GG70) take the reverse holo slot, together in about every third pack. The sample varies by rarity (634 to 14,120 packs) and the rarest cards are the least certain; Card Shop Live (1,000 packs) found Pikachu 160 more often, 1:67. The odds of a regular holo are derived. The set wasn't sold in booster boxes.",
    },
    sources: [
      simWiki("634–14\u00a0120"),
      { label: tx({ cs: "Card Shop Live – Crown Zenith hit rates (1 000 balíčků)", en: "Card Shop Live – Crown Zenith hit rates (1,000 packs)" }), url: "https://cardshoplive.com/pages/hit-rates-for-pokemon-crown-zenith" },
    ],
  },
  swsh12: {
    colors: ["#1c2540", "#b9c7e6"],
    slots: swshSlots(
      [
        outcome("Alternate Art", 1 / 160.7),
        outcome("Rare Secret", 1 / 101.1),
        outcome("Rare Rainbow", 1 / 83),
        outcome("Rare Ultra", 1 / 39 + 1 / 105),
        outcome("Rare Holo VMAX", 1 / 142),
        outcome("Rare Holo VSTAR", 1 / 33.1),
        outcome("Rare Holo V", 1 / 8.43),
      ],
      [
        outcome("Trainer Gallery Gold", 1 / 114.6),
        outcome("Trainer Gallery VMAX", 1 / 146.66),
        outcome("Trainer Gallery Supporter", 1 / 75.5),
        outcome("Trainer Gallery V", 1 / 83.2),
        outcome("Radiant Rare", 1 / 21.6),
        outcome("Trainer Gallery", 1 / 12.1),
      ],
      "Reverse holo / Trainer Gallery / Radiant",
    ),
    note: {
      cs: "Karty Trainer Gallery (TG01–TG30) a Radiant padají místo reverse holo. Alt arty jsou čtyři (Unown V, Skuntank V, Regidrago V, Lugia V), takže konkrétní Lugia V padne zhruba jednou za 640 balíčků. Šance na obyčejnou holo kartu je dopočítaná.",
      en: "Trainer Gallery cards (TG01–TG30) and Radiants take the reverse holo slot. There are four alt arts (Unown V, Skuntank V, Regidrago V, Lugia V), so Lugia V in particular turns up about once in 640 packs. The odds of a regular holo are derived.",
    },
    sources: [simWiki("3\u00a0166–17\u00a0930"), ELITE_FOURUM_TCGP],
  },
  swsh11: {
    colors: ["#1a1238", "#b06cf0"],
    slots: swshSlots(
      [
        outcome("Alternate Art", 1 / 251.6),
        outcome("Rare Secret", 1 / 118.4),
        outcome("Rare Rainbow", 1 / 71.45),
        outcome("Rare Ultra", 1 / 29.2),
        outcome("Rare Holo VMAX", 1 / 158.5),
        outcome("Rare Holo VSTAR", 1 / 25.1),
        outcome("Rare Holo V", 1 / 8.5),
      ],
      [
        outcome("Trainer Gallery Gold", 1 / 122.3),
        outcome(["Trainer Gallery VMAX", "Trainer Gallery Supporter"], 1 / 56),
        outcome("Trainer Gallery V", 1 / 73.23),
        outcome("Radiant Rare", 1 / 20.1),
        outcome("Trainer Gallery", 1 / 11.88),
      ],
      "Reverse holo / Trainer Gallery / Radiant",
    ),
    note: {
      cs: "Karty Trainer Gallery (TG01–TG30) a Radiant padají místo reverse holo. Alt arty jsou čtyři (Rotom V, Aerodactyl V, Galarian Perrserker V, Giratina V): použit je větší vzorek 1:252, TCGplayer uvádí 1:201. Konkrétní Giratina V tak padne zhruba jednou za 1 000 balíčků. Šance na obyčejnou holo kartu je dopočítaná.",
      en: "Trainer Gallery cards (TG01–TG30) and Radiants take the reverse holo slot. There are four alt arts (Rotom V, Aerodactyl V, Galarian Perrserker V, Giratina V): the larger sample, 1:252, is used; TCGplayer reports 1:201. Giratina V in particular turns up about once in 1,000 packs. The odds of a regular holo are derived.",
    },
    sources: [simWiki("26\u00a0293–36\u00a0229"), ELITE_FOURUM_TCGP],
  },
  swsh9: {
    colors: ["#1b2350", "#f6cf5a"],
    slots: swshSlots(
      [
        outcome("Alternate Art", 1 / 144),
        outcome("Rare Secret", 1 / 133.3),
        outcome("Rare Rainbow", 1 / 68.2),
        outcome("Rare Ultra", 1 / 28.45),
        outcome("Rare Holo VMAX", 1 / 82),
        outcome("Rare Holo VSTAR", 1 / 58.4),
        outcome("Rare Holo V", 1 / 7),
      ],
      [
        outcome("Trainer Gallery Gold", 1 / 221.5),
        outcome(["Trainer Gallery VMAX", "Trainer Gallery Supporter"], 1 / 92),
        outcome("Trainer Gallery V", 1 / 112.8),
        outcome("Trainer Gallery", 1 / 17.5),
      ],
      "Reverse holo / Trainer Gallery",
    ),
    note: {
      cs: "Karty Trainer Gallery (TG01–TG30) padají místo reverse holo. Alt arty jsou čtyři (Charizard V, Lumineon V, Honchkrow V, Arceus V), takže konkrétní Charizard V padne zhruba jednou za 580 balíčků. Šance na obyčejnou holo kartu je dopočítaná.",
      en: "Trainer Gallery cards (TG01–TG30) take the reverse holo slot. There are four alt arts (Charizard V, Lumineon V, Honchkrow V, Arceus V), so Charizard V in particular turns up about once in 580 packs. The odds of a regular holo are derived.",
    },
    sources: [simWiki("5\u00a0982–8\u00a0934"), ELITE_FOURUM],
  },
  swsh8: {
    colors: ["#2a0f3d", "#f05fa8"],
    slots: swshSlots([
      outcome("Alternate Art VMAX", 1 / 271),
      outcome("Alternate Art", 1 / 131),
      outcome("Rare Secret", 1 / 124),
      outcome("Rare Rainbow", 1 / 125),
      outcome("Rare Ultra", 1 / 61 + 1 / 70),
      outcome("Rare Holo VMAX", 1 / 29),
      outcome("Rare Holo V", 1 / 8),
    ]),
    note: {
      cs: "Sada má 284 karet. Alt arty: pět V (Celebi, Mew, Sandaconda, Genesect, Greedent) dohromady 1:131 a čtyři VMAX (Inteleon, Mew, Espeon, Gengar) dohromady 1:271, takže konkrétní Gengar VMAX padne zhruba jednou za 1 100 balíčků. Šance na obyčejnou holo kartu je dopočítaná.",
      en: "The set has 284 cards. Alt arts: five Vs (Celebi, Mew, Sandaconda, Genesect, Greedent) together 1:131 and four VMAX (Inteleon, Mew, Espeon, Gengar) together 1:271, so Gengar VMAX in particular turns up about once in 1,100 packs. The odds of a regular holo are derived.",
    },
    sources: [simWiki("7\u00a0344–12\u00a0405"), ELITE_FOURUM_TCGP],
  },
  cel25: {
    colors: ["#1d1d22", "#f2c230"],
    slots: [
      fixedSlot("Rare (foil)", 2, ["Rare"]),
      {
        label: "Holo / V / VMAX",
        count: 1,
        hits: [
          outcome("Rare Secret", 1 / 147),
          outcome("Rare Ultra", 1 / 24.5),
          outcome("Rare Holo VMAX", 1 / 13),
          outcome("Rare Holo V", 1 / 4),
        ],
        // Pikachu 5 má v měření 1:9, ostatní čtyři holo karty vyjdou podobně (1:8 každá).
        base: { rarities: ["Rare Holo"], variant: "normal" },
      },
      {
        label: "Classic Collection",
        count: 1,
        hits: [outcome("Classic Collection", 1 / 18.25 + 1 / 15.3 + 1 / 64 + 1 / 9.3 + 1 / 6.25)],
        base: { rarities: ["Rare"], variant: "normal" },
      },
    ],
    // Reprinty nejsou stejně časté. Měření (9 163 balíčků) je dělí do pěti skupin; váha karty je
    // šance skupiny dělená počtem jejích karet.
    weights: {
      ...weightGroup(1 / 6.25, ["cel25c-8_A", "cel25c-15_A4", "cel25c-15_A3", "cel25c-9_A", "cel25c-73_A", "cel25c-15_A2"]),
      ...weightGroup(1 / 9.3, ["cel25c-86_A", "cel25c-20_A", "cel25c-2_A", "cel25c-24_A", "cel25c-15_A1"]),
      ...weightGroup(1 / 15.3, ["cel25c-107_A", "cel25c-113_A", "cel25c-109_A", "cel25c-114_A", "cel25c-93_A", "cel25c-88_A"]),
      ...weightGroup(1 / 64, ["cel25c-145_A"]),
      ...weightGroup(1 / 18.25, ["cel25c-17_A", "cel25c-4_A", "cel25c-54_A", "cel25c-97_A", "cel25c-76_A", "cel25c-66_A", "cel25c-60_A"]),
    },
    box: false,
    note: {
      cs: "Výroční sada: jen 4 karty, všechny lesklé. Reprinty Classic Collection nejsou stejně časté: Charizard, Umbreon ★, Shining Magikarp, Mewtwo-EX, Xerneas-EX, M Rayquaza-EX a Tapu Lele-GX padnou každý zhruba jednou za 128 balíčků, nejběžnější (např. Dark Gyarados) jednou za 38. Reprinty podle 9 163 balíčků. Sada se neprodávala v booster boxech.",
      en: "An anniversary set: only 4 cards, all of them foil. Classic Collection reprints aren't equally common: Charizard, Umbreon ★, Shining Magikarp, Mewtwo-EX, Xerneas-EX, M Rayquaza-EX and Tapu Lele-GX each turn up about once in 128 packs, the most common ones (e.g. Dark Gyarados) once in 38. Reprints are based on 9,163 packs. The set wasn't sold in booster boxes.",
    },
    sources: [simWiki("9\u00a0163"), ELITE_FOURUM],
  },
  swsh7: {
    colors: ["#0d2a4a", "#4fc3f7"],
    slots: [
      commons(5),
      uncommons(3),
      {
        label: "Reverse holo",
        count: 1,
        hits: [],
        base: { rarities: ["Common", "Uncommon", "Rare", "Rare Holo"], variant: "reverse" },
      },
      {
        label: "Rare",
        count: 1,
        hits: [
          { rarities: ["Rare Secret"], variant: "normal", p: 1 / 110 },
          { rarities: ["Alternate Art VMAX"], variant: "normal", p: 1 / 250 },
          { rarities: ["Rare Rainbow"], variant: "normal", p: 1 / 88 },
          { rarities: ["Alternate Art"], variant: "normal", p: 1 / 100 },
          { rarities: ["Rare Ultra"], variant: "normal", p: 1 / 26 },
          { rarities: ["Rare Holo VMAX"], variant: "normal", p: 1 / 18 },
          { rarities: ["Rare Holo V"], variant: "normal", p: 1 / 9.5 },
          { rarities: ["Rare Holo"], variant: "normal", p: 1 / 3 },
        ],
        base: { rarities: ["Rare"], variant: "normal" },
      },
    ],
    note: {
      cs: "Éra Sword & Shield: 5 Common, 3 Uncommon, reverse holo a jedna vzácnější karta. V, VMAX, full art, rainbow a zlaté podle Card Codex; alt arty (11 V, 6 VMAX vč. Umbreon VMAX) oficiální data nemají – odhad: alt art V 1:100 (DripShop uvádí 1,2 %), alt art VMAX 1:250, tedy konkrétní alt art VMAX zhruba 1:1500.",
      en: "Sword & Shield era: 5 Commons, 3 Uncommons, a reverse holo and one rarer card. V, VMAX, full art, rainbow and gold from Card Codex; alt arts (11 V, 6 VMAX incl. Umbreon VMAX) have no official data – estimate: alt art V 1:100 (DripShop reports 1.2%), alt art VMAX 1:250, so a specific alt art VMAX is roughly 1:1500.",
    },
    sources: [
      { label: "Card Codex – Evolving Skies pull rates", url: "https://cardcodex.com/pokemon/sword-shield/evolving-skies/evolving-skies-half-booster-box-swsh7/" },
      { label: tx({ cs: "cardtracker.au – alt art V 1,2 % (DripShop)", en: "cardtracker.au – alt art V 1.2% (DripShop)" }), url: "https://cardtracker.au/insights/guides/pokemon-card-pull-rates" },
    ],
  },
  swsh45: {
    colors: ["#2a1440", "#ffd166"],
    slots: swshSlots(
      [
        outcome("Rare Rainbow", 1 / 81.6),
        // full art trenéři 1:31,6 a full art Alcremie V 1:192,6
        outcome("Rare Ultra", 1 / 31.6 + 1 / 192.6),
        outcome("Rare Holo VMAX", 1 / 19.7),
        outcome("Rare Holo V", 1 / 9),
      ],
      [
        outcome("Shiny Vault Gold", 1 / 98.8),
        outcome("Shiny Vault VMAX", 1 / 28),
        // Souhrn má u shiny V překlep „1:1.16“, zjevně 1:16. Druhý zdroj (2 187 balíčků) dává
        // shiny V a VMAX dohromady 8,96 %, tedy samotné V zhruba 1:19.
        outcome("Shiny Vault V", 1 / 16),
        outcome("Amazing Rare", 1 / 17.25),
        outcome("Shiny Vault", 1 / 4.45),
      ],
      "Reverse holo / Shiny Vault / Amazing Rare",
    ),
    box: false,
    note: {
      cs: "Shiny karty (SV001–SV122) a Amazing Rare padají místo reverse holo. Konkrétní Charizard VMAX (SV107) je jeden ze sedmi shiny VMAX, vychází zhruba na 1:196. U shiny V se zdroje rozcházejí (1:16 až 1:19), použito 1:16. Šance na obyčejnou holo kartu je dopočítaná. Sada se neprodávala v booster boxech.",
      en: "Shiny cards (SV001–SV122) and Amazing Rares take the reverse holo slot. Charizard VMAX (SV107) is one of seven shiny VMAX, so it works out at roughly 1:196. Sources disagree on shiny Vs (1:16 to 1:19); 1:16 is used. The odds of a regular holo are derived. The set wasn't sold in booster boxes.",
    },
    sources: [simWiki("2\u00a0959–5\u00a0146"), ELITE_FOURUM],
  },

  // --- XY ------------------------------------------------------------------
  xy12: {
    colors: ["#1c2a5e", "#ff8a3c"],
    slots: [
      commons(5),
      {
        // tajné karty padají místo Uncommon: 1:23,2 na každou ze tří, tedy 1:7,7 na balíček
        label: "Uncommon / Retro Secret Rare",
        count: 3,
        hits: [outcome("Retro Secret Rare", 1 / 23.2)],
        base: { rarities: ["Uncommon"], variant: "normal" },
      },
      {
        label: "Reverse holo / BREAK",
        count: 1,
        hits: [outcome("Rare BREAK", 1 / 20.1)],
        base: { rarities: ["Common", "Uncommon", "Rare", "Holo Rare"], variant: "reverse" },
      },
      {
        label: "Rare",
        count: 1,
        hits: [outcome("Rare Ultra", 1 / 15), outcome("Rare Holo EX", 1 / 8.3), outcome("Holo Rare", 1 / 10.1)],
        base: { rarities: ["Rare"], variant: "normal" },
      },
    ],
    note: {
      cs: "Šance podle 1 712 balíčků. Tajné karty (109–113) jsou tu nezvykle časté a padají místo Uncommon, obyčejná holo karta je naopak vzácnější než EX. Souhrn uvádí zvlášť „zlaté“ karty 1:15; bereme je jako full arty (100–108), což odpovídá i Card Codexu.",
      en: "Odds based on 1,712 packs. Secret cards (109–113) are unusually common here and replace an Uncommon, while a regular holo is rarer than an EX. The data lists “gold” cards at 1:15; we take these to be the full arts (100–108), which matches Card Codex.",
    },
    sources: [
      simWiki("1\u00a0712"),
      { label: "Card Codex – Evolutions", url: "https://cardcodex.com/pokemon/xy/evolutions/evolutions-gengar-ex-box-xy12/" },
    ],
  },

  // --- Wizards of the Coast --------------------------------------------------
  base1: {
    colors: ["#14264f", "#f4c430"],
    slots: [
      // Pořadí a poměr Common / energie se mezi popisy liší (5 + 2, jinde 6 + 1).
      commons(5),
      uncommons(3),
      fixedSlot("Basic Energy", 2, ["Basic Energy"]),
      {
        label: "Rare",
        count: 1,
        hits: [outcome("Holo Rare", 1 / 3)],
        base: { rarities: ["Rare"], variant: "normal" },
      },
    ],
    basis: "traditional",
    note: {
      cs: "Balíček z roku 1999 má 11 karet, jednu vzácnou a žádné reverse holo. Holo karta v každém třetím balíčku je tradičně uváděná hodnota, ne měření; konkrétní Charizard tak vychází na 1:48. Dvě základní energie v balíčku jsou odhad, některé popisy uvádějí jen jednu. Machamp byl ve skutečnosti jen ve startovním balíčku pro dva hráče, tady padá i z boosteru, aby šla sada dokončit.",
      en: "The 1999 pack has 11 cards, one rare and no reverse holo. A holo in every third pack is the traditionally quoted figure, not a measurement; Charizard in particular works out at 1:48. Two basic energies per pack is an estimate, some descriptions list only one. Machamp really came only in the 2-player starter set; here it drops from boosters too, so the set can be completed.",
    },
    sources: [{ label: tx({ cs: "Pack Simulator wiki – složení starých balíčků", en: "Pack Simulator wiki – contents of old packs" }), url: SIM_WIKI }],
  },
};

/** Výchozí profil pro sadu, pro kterou zatím nemáme naměřené šance. */
export const DEFAULT_PACK: PackProfile = {
  colors: ["#23324a", "#8aa4c8"],
  slots: standardSlots(megaEvolutionRates()),
  note: {
    cs: "Pro tuto sadu zatím nejsou naměřené šance, používají se průměrné hodnoty éry Mega Evolution.",
    en: "There are no measured odds for this set yet; average Mega Evolution era values are used.",
  },
  sources: [],
};

export const packProfile = (setId: string): PackProfile => PACKS[setId] ?? DEFAULT_PACK;

/**
 * Očekávaný počet karet každé rarity v jednom balíčku (včetně god packu). Výsledek slotu
 * s více raritami se dělí podle počtu karet každé z nich v sadě (poolSizes).
 */
export function expectedPerPack(profile: PackProfile, poolSizes: Map<string, number>): Map<string, number> {
  const out = new Map<string, number>();
  const distribute = (rarities: string[], amount: number) => {
    const sizes = rarities.map((r) => poolSizes.get(r) ?? 0);
    const total = sizes.reduce((a, b) => a + b, 0);
    if (!total) return;
    rarities.forEach((r, i) => out.set(r, (out.get(r) ?? 0) + (amount * sizes[i]) / total));
  };
  const addSlots = (slots: Slot[], weight: number) => {
    for (const slot of slots) {
      let rest = 1;
      for (const hit of slot.hits) {
        const p = hit.p ?? 0;
        rest -= p;
        if (hit.variant === "normal") distribute(hit.rarities, weight * slot.count * p);
      }
      if (slot.base.variant === "normal") distribute(slot.base.rarities, weight * slot.count * rest);
    }
  };
  const god = profile.godPack?.p ?? 0;
  addSlots(profile.slots, 1 - god);
  if (profile.godPack) addSlots(profile.godPack.slots, god);
  return out;
}

/** Provedení, ve kterých karta téhle rarity z balíčků sady padá (i z god packu), v pořadí pro album: jedno místo v master setu za každé. */
export function printsOf(profile: PackProfile, rarity: string): Variant[] {
  const outcomes = [...profile.slots, ...(profile.godPack?.slots ?? [])].flatMap((s) => [s.base, ...s.hits]);
  const found = new Set(outcomes.filter((o) => o.rarities.includes(rarity)).map((o) => o.variant));
  return found.size ? (Object.keys(VARIANT_LABEL) as Variant[]).filter((v) => found.has(v)) : ["normal"];
}

/** Celkový počet karet v balíčku. */
export const packSize = (profile: PackProfile): number =>
  profile.slots.reduce((n, s) => n + s.count, 0);

/**
 * Šance na balíček pro každou raritu, která může padnout ve vzácném slotu,
 * přepočtená na tvar „1 : X“ pro zobrazení v obchodě.
 */
export function oddsTable(profile: PackProfile): { label: string; p: number }[] {
  const rows: { label: string; p: number }[] = [];
  for (const slot of profile.slots) {
    for (const hit of slot.hits) {
      const name =
        hit.variant === "normal" ? hit.rarities.join(" / ") : `${VARIANT_LABEL[hit.variant]} (C/U/R)`;
      rows.push({ label: name, p: (hit.p ?? 0) * slot.count });
    }
  }
  if (profile.godPack) rows.push({ label: t.odds.godPackRow, p: profile.godPack.p });
  return rows.sort((a, b) => b.p - a.p);
}
