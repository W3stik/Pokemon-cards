// Společné pomůcky pro skripty, které berou data z TCGdex (ceny, obrázky karet).
import { isGallery, normName, printedNumber, TCGDEX_IDS } from "../src/tcgdexSets.js";

export const API = "https://api.tcgdex.net/v2/en";
export const CONCURRENCY = 8;
export const HEADERS = { "User-Agent": "BoosterLab (github.com/W3stik/Pokemon-cards)" };

export async function getJson(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (i >= tries) throw new Error(`${url}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 500 * i));
    }
  }
}

/** Zpracuje položky souběžně; chyba u položky vrátí `{ error }` místo výsledku. */
export async function pool(items, fn, concurrency = CONCURRENCY) {
  const results = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i]).catch((err) => ({ error: err.message }));
      }
    }),
  );
  return results;
}

/** Stejná karta podle jména, s tolerancí k diakritice, interpunkci a příponám („ex“ apod.). */
const loose = (name) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
const sameName = (a, b) => {
  const x = loose(a);
  const y = loose(b);
  return x === y || x.startsWith(y) || y.startsWith(x);
};

/** Páry [naše id, karta TCGdex] podle jména; stejná jména (např. dvě poloviny LEGEND) v pořadí. */
function pairByName(ours, remoteCards) {
  const queues = new Map();
  for (const c of remoteCards) {
    const key = normName(c.name);
    queues.set(key, [...(queues.get(key) ?? []), c]);
  }
  return ours.flatMap((c) => {
    const match = queues.get(normName(c.name))?.shift();
    if (!match) console.warn(`  ${c.id} („${c.name}“) v TCGdex nenalezena`);
    return match ? [[c.id, match]] : [];
  });
}

/** Páry galerie (Trainer Gallery, Shiny Vault): podle čísla, jméno musí sedět. */
function pairGallery(ours, remoteCards) {
  const byLocalId = new Map(remoteCards.map((c) => [c.localId, c]));
  return ours.flatMap((c) => {
    const match = byLocalId.get(printedNumber(c.number, c.prefix));
    if (match && sameName(c.name, match.name)) return [[c.id, match]];
    console.warn(`  ${c.id} („${c.name}“) v TCGdex nenalezena`);
    return [];
  });
}

/**
 * Spáruje naše karty sady s kartami TCGdex: hlavní sadu a galerie podle čísla, reprinty podle jména.
 * Vrací `{ remote, pairs: [[naše id, karta TCGdex], …] }`, nebo null, když sada v TCGdex není.
 */
export async function pairSet(set, cards, tcgdexSets) {
  const knownId = TCGDEX_IDS[set.id];
  const remote = tcgdexSets.find((s) => (knownId ? s.id === knownId : s.name.toLowerCase() === set.name.toLowerCase()));
  if (!remote) {
    console.warn(`${set.id}: sada „${set.name}“ v TCGdex není`);
    return null;
  }
  const byNumber = new Map(cards.filter((c) => !c.prefix).map((c) => [c.number, c]));
  const { cards: list } = await getJson(`${API}/sets/${remote.id}`);
  // Podle čísla, ale jen když sedí i jméno: číslování se občas liší
  // (Black Bolt č. 80 je u nás Antique Cover Fossil, v TCGdex Escavalier).
  const pairs = list.flatMap((c) => {
    const ours = byNumber.get(Number(c.localId));
    if (!ours) return [];
    if (!sameName(ours.name, c.name)) {
      console.warn(`  ${ours.id} („${ours.name}“) má v TCGdex pod stejným číslem „${c.name}“, vynechána`);
      return [];
    }
    return [[ours.id, c]];
  });

  // Podsady sloučené do hlavní sady: id naší podsady je v id karty (swsh11tg-TG03).
  const subsets = Map.groupBy(cards.filter((c) => c.prefix), (c) => c.id.slice(0, c.id.lastIndexOf("-")));
  // Obrázky hlavní sady: https://assets.tcgdex.net/en/swsh/swsh11
  const base = list.find((c) => c.image)?.image.replace(/\/[^/]+$/, "");
  for (const [id, ours] of subsets) {
    const sub = await getJson(`${API}/sets/${TCGDEX_IDS[id]}`).catch(() => null);
    if (!sub) {
      console.warn(`${set.id}: podsada ${id} v TCGdex není`);
      continue;
    }
    if (isGallery(ours[0].prefix)) {
      // Obrázky galerií TCGdex u karet neuvádí, leží ale ve složce hlavní sady (swsh11/TG03).
      // Volající každou adresu ověřuje, takže když zmizí, zůstane původní obrázek.
      pairs.push(...pairGallery(ours, sub.cards).map(([ourId, c]) => [ourId, { ...c, image: c.image ?? `${base}/${c.localId}` }]));
    } else pairs.push(...pairByName(ours, sub.cards));
  }
  return { remote, pairs };
}
