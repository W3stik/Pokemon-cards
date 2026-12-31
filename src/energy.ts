// Základní energie, která leží ve skutečném balíčku navíc za deseti kartami (od éry Sword & Shield).
// Do číslování sady nepatří, proto se jen ukáže při otevírání: nezapisuje se do sbírky, historie
// ani statistik. Base Set a Evolutions mají energie mezi svými kartami, ty se sbírají normálně.
import { packProfile, packSize } from "./odds";
import type { Card } from "./types";

const TYPES = ["Grass", "Fire", "Water", "Lightning", "Psychic", "Fighting", "Darkness", "Metal"];

const energies = (set: string): Card[] =>
  TYPES.map((type, i) => ({
    id: `${set}-${i + 1}`,
    name: `Basic ${type} Energy`,
    number: i + 1,
    rarity: "Basic Energy",
    supertype: "Energy",
    subtypes: ["Basic"],
    types: [type],
    hp: null,
    artist: null,
    img: `https://images.scrydex.com/pokemon/${set}-${i + 1}/small`,
    imgLarge: `https://images.scrydex.com/pokemon/${set}-${i + 1}/large`,
  }));

/** Tisk éry Mega Evolution (mee) a Scarlet & Violet (sve); Sword & Shield používá také sve, vlastní obrázky zdroj nemá. */
export const LOOSE_ENERGIES = { mee: energies("mee"), sve: energies("sve") };

export const isLooseEnergy = (card: Card) => /^(mee|sve)-/.test(card.id);

/** Má balíček sady energii navíc? Malé výroční balíčky (Celebrations, 30th Celebration) ji nemají. */
export const hasLooseEnergy = (setId: string) => /^(swsh|[rz]?sv|me)\d/.test(setId) && packSize(packProfile(setId)) === 10;

export const drawLooseEnergy = (setId: string, rng: () => number = Math.random): Card | null =>
  hasLooseEnergy(setId) ? LOOSE_ENERGIES[setId.startsWith("me") ? "mee" : "sve"][Math.floor(rng() * TYPES.length)] : null;
