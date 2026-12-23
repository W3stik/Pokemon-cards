// Stáhne sady a jejich karty z otevřeného repozitáře PokemonTCG/pokemon-tcg-data
// (stejná data, jaká vrací api.pokemontcg.io) a uloží je zmenšené do public/data.
// Bere všechny booster sady vybraných ér (SERIES) a jednotlivé starší sady
// (EXTRA_SETS). Spouští se ručně:
//   npm run data                    všechny sady
//   npm run data -- me6 base1       jen vyjmenované (ostatní soubory ani jejich záznamy
//                                   v sets.json se nemění a nestahují)
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAW = "https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "data");
// Éry, ze kterých se berou všechny booster sady, a vybrané sady starších ér.
const SERIES = ["Mega Evolution", "Scarlet & Violet"];
const EXTRA_SETS = [
  "swsh12pt5", // Crown Zenith
  "swsh12", // Silver Tempest
  "swsh11", // Lost Origin
  "swsh9", // Brilliant Stars
  "swsh8", // Fusion Strike
  "cel25", // Celebrations
  "swsh7", // Evolving Skies
  "swsh45", // Shining Fates
  "xy12", // Evolutions
  "base1", // Base Set
];
const ONLY = process.argv.slice(2);

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

// Promo sady a podobné produkty se v booster balíčcích neprodávají.
const isBoosterSet = (s) => !/promo|energies|trainer kit|mcdonald/i.test(s.name);

// Podsady, které se prodávají v balíčcích jiné sady (podsada → hlavní sada).
//   reprinty (Classic Collection)  jedna rarita, čísla podle pořadí (CC1–CC30)
//   galerie a Shiny Vault          vlastní čísla (TG01, GG01, SV001) a rarita podle druhu karty:
//                                  ve zdroji mají V, VMAX… stejnou raritu jako karty hlavní sady,
//                                  padají ale z jiného slotu a s jinou šancí (GALLERY)
const gallery = (parent, label, prefix) => ({ parent, label, prefix, gallery: true });
const SUBSETS = {
  me55c: { parent: "me55", label: "Classic Collection", prefix: "CC" },
  cel25c: { parent: "cel25", label: "Classic Collection", prefix: "CC" },
  swsh9tg: gallery("swsh9", "Trainer Gallery", "TG"),
  swsh11tg: gallery("swsh11", "Trainer Gallery", "TG"),
  swsh12tg: gallery("swsh12", "Trainer Gallery", "TG"),
  swsh12pt5gg: gallery("swsh12pt5", "Galarian Gallery", "GG"),
  swsh45sv: gallery("swsh45", "Shiny Vault", "SV"),
};
/** Rarita ve zdroji → přípona za názvem galerie („Trainer Gallery VMAX“). */
const GALLERY = {
  "Trainer Gallery Rare Holo": "",
  "Rare Shiny": "",
  "Rare Holo V": " V",
  "Rare Holo VMAX": " VMAX",
  "Rare Holo VSTAR": " VSTAR",
  "Rare Ultra": " Supporter",
  "Rare Secret": " Gold",
};
function galleryRarity(sub, c) {
  const suffix = GALLERY[c.rarity];
  if (suffix === undefined) throw new Error(`${c.id}: neznámá rarita podsady „${c.rarity}“`);
  return sub.label + suffix;
}

/** Jména, která se ve zdroji liší od toho, jak se sada opravdu jmenuje. */
const SET_NAMES = { base1: "Base Set" };

const allSets = await getJson(`${RAW}/sets/en.json`);
const wanted = allSets.filter(
  (s) => isBoosterSet(s) && !SUBSETS[s.id] && (SERIES.includes(s.series) || EXTRA_SETS.includes(s.id)),
);
const unknown = ONLY.filter((id) => !wanted.some((s) => s.id === id));
if (unknown.length) throw new Error(`Neznámá sada: ${unknown.join(", ")} (starší sady přidej do EXTRA_SETS)`);
const sets = ONLY.length ? wanted.filter((s) => ONLY.includes(s.id)) : wanted;

await mkdir(OUT, { recursive: true });

// Náhledy z images.pokemontcg.io jsou PNG kolem 160 kB, stejné obrázky na Scrydexu
// (CDN, na kterou projekt přechází) mají stejné rozlišení a třetinovou velikost.
const smallImage = (c) =>
  /^https:\/\/images\.pokemontcg\.io\/[^/]+\/[^/]+\.png$/.test(c.images.small)
    ? `https://images.scrydex.com/pokemon/${c.id}/small`
    : c.images.small;

// Číslo karty bereme z jejího id (sada-číslo): ve zdroji je občas chybně, např. Black Bolt
// zsv10pt5-80 (Antique Cover Fossil) má number 60 jako Escavalier.
function cardNumber(c) {
  const fromId = c.id.slice(c.id.lastIndexOf("-") + 1);
  if (/^\d+$/.test(fromId) && Number(fromId) !== Number(c.number)) {
    console.warn(`  ${c.id}: číslo ${c.number} nesedí s id, použito ${fromId}`);
    return Number(fromId);
  }
  return Number(c.number);
}

// Chybné rarity ve zdroji (ověřeno proti TCGdex a Bulbapedii): Victini z Black Bolt a White
// Flare je Black White Rare (ve zdroji „Rare“, takže by padal jako obyčejná karta), Archen
// č. 131 z White Flare je Illustration Rare (ve zdroji „Uncommon“).
const RARITY_FIXES = {
  "zsv10pt5-171": "Black White Rare",
  "rsv10pt5-172": "Black White Rare",
  "rsv10pt5-131": "Illustration Rare",
  // Celebrations: zlatá Mew č. 25 je ve zdroji „Rare Holo“ jako obyčejné holo karty.
  "cel25-25": "Rare Secret",
  // Alt arty, které pravidlo markAltArts nepozná: nemají vedle sebe běžný full art / rainbow
  // téhož Pokémona, nebo je mezi nimi jiná karta. Seznam podle jmen produktů TCGplayer
  // („Alternate Full Art“, „Alternate Art Secret“); hlídá ho test.
  "swsh8-245": "Alternate Art", // Celebi V
  "swsh8-252": "Alternate Art", // Sandaconda V
  "swsh8-266": "Alternate Art VMAX", // Inteleon VMAX
  "swsh8-270": "Alternate Art VMAX", // Espeon VMAX
  "swsh8-271": "Alternate Art VMAX", // Gengar VMAX
};

// Rarity, které v těchhle sadách znamenají něco jiného než jinde. Holo karta je v Base Set
// nejlepší, co může padnout, a v Evolutions je vzácnější než EX: dostane vlastní raritu, aby
// ji hra odhalovala jako vzácnou („Rare Holo“ ze Sword & Shield zůstává obyčejná). Tajné karty
// Evolutions padají v každém osmém balíčku, nejsou to zlaté karty jako „Rare Secret“ jinde.
const SET_RARITIES = {
  base1: { "Rare Holo": "Holo Rare" },
  xy12: { "Rare Holo": "Holo Rare", "Rare Secret": "Retro Secret Rare" },
};
/** Sady, ve kterých se základní energie sbírají (mají číslo, ve zdroji ale žádnou raritu). */
const ENERGY_SETS = ["base1"];

const setIdOf = (c) => c.id.slice(0, c.id.lastIndexOf("-"));
function rarityOf(c) {
  if (RARITY_FIXES[c.id]) return RARITY_FIXES[c.id];
  if (c.rarity === "MEGA_ATTACK_RARE") return "Mega Attack Rare";
  if (!c.rarity && c.supertype === "Energy" && ENERGY_SETS.includes(setIdOf(c))) return "Basic Energy";
  return SET_RARITIES[setIdOf(c)]?.[c.rarity] ?? c.rarity;
}

// Éra Sword & Shield: alternativní ilustrace (alt arty) mají ve zdroji stejnou raritu
// jako běžný full art / rainbow, ale jsou mnohem vzácnější. Jsou to vždy druhé ze dvou
// po sobě jdoucích karet téhož Pokémona (Evolving Skies: Umbreon V 188 a alt art 189).
const ALT_ART = { "Rare Ultra": "Alternate Art", "Rare Rainbow": "Alternate Art VMAX" };
function markAltArts(cards) {
  for (let i = 1; i < cards.length; i++) {
    const [prev, card] = [cards[i - 1], cards[i]];
    if (ALT_ART[card.rarity] && card.supertype === "Pokémon" && prev.name === card.name && prev.rarity === card.rarity) {
      card.rarity = ALT_ART[card.rarity];
    }
  }
}

const slimCard = (c) => ({
  id: c.id,
  name: c.name,
  number: cardNumber(c),
  rarity: rarityOf(c),
  supertype: c.supertype,
  subtypes: c.subtypes ?? [],
  types: c.types ?? [],
  hp: c.hp ?? null,
  artist: c.artist ?? null,
  img: smallImage(c),
  imgLarge: c.images.large,
});

const index = [];
for (const set of sets) {
  const cards = await getJson(`${RAW}/cards/en/${set.id}.json`);
  const slim = cards
    // Karty s nečíselným číslem (např. R/G/B varianty) se v balíčcích nevyskytují.
    .filter((c) => /^\d+$/.test(c.number) && rarityOf(c))
    .map(slimCard)
    .sort((a, b) => a.number - b.number);
  if (set.series === "Sword & Shield") markAltArts(slim);

  // Reprinty z podsady mají původní čísla ze starých sad, proto je přečíslujeme
  // podle pořadí (CC1–CC30) a původní raritu si necháme jen pro zobrazení.
  // Galerie mají čísla vlastní (TG01), prefix se ukládá zvlášť.
  for (const [subId, sub] of Object.entries(SUBSETS)) {
    if (sub.parent !== set.id) continue;
    const subCards = await getJson(`${RAW}/cards/en/${subId}.json`);
    subCards.forEach((c, i) =>
      slim.push(
        sub.gallery
          ? { ...slimCard(c), number: Number(c.number.replace(sub.prefix, "")), prefix: sub.prefix, rarity: galleryRarity(sub, c) }
          : {
              ...slimCard(c),
              number: i + 1,
              prefix: sub.prefix,
              rarity: sub.label,
              printedRarity: c.rarity === sub.label ? null : (c.rarity ?? null),
            },
      ),
    );
  }

  await writeFile(join(OUT, `${set.id}.json`), JSON.stringify(slim));
  index.push({
    id: set.id,
    name: SET_NAMES[set.id] ?? set.name,
    series: set.series,
    code: set.ptcgoCode ?? null,
    releaseDate: set.releaseDate.replaceAll("/", "-"),
    printedTotal: set.printedTotal,
    total: slim.length,
    logo: set.images.logo,
    symbol: set.images.symbol,
  });
  console.log(`${set.id.padEnd(10)} ${set.name.padEnd(22)} ${slim.length} karet`);
}

// Při stahování jen některých sad zůstanou ostatní v seznamu beze změny.
const kept = ONLY.length ? JSON.parse(await readFile(join(OUT, "sets.json"), "utf8")).filter((s) => !ONLY.includes(s.id)) : [];
const all = [...kept, ...index].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
await writeFile(join(OUT, "sets.json"), JSON.stringify(all, null, 1));
console.log(`Hotovo: staženo ${index.length}, celkem ${all.length} sad v ${OUT}`);

// Menší obrázky (WebP z TCGdex), kde jsou k dispozici; bere si stejné argumenty.
await import("./fetch-images.mjs");
