// Výklad cen z TCGdex (pole `pricing` u karty). Sdílí ho aplikace (src/prices.ts)
// i skript scripts/fetch-prices.mjs, proto je v čistém JavaScriptu (typy v .d.ts).

const num = (v) => (typeof v === "number" && v > 0 ? Math.round(v * 100) / 100 : undefined);

/** Cardmarket trend v EUR a TCGplayer market v USD; chybějící ceny se vynechají. */
export function parseTcgdexPricing(pricing) {
  const cm = pricing?.cardmarket ?? {};
  const tp = pricing?.tcgplayer ?? {};
  const market = (k) => num(tp[k]?.marketPrice) ?? num(tp[k]?.midPrice);
  // Nejstarší sady (Jungle až Neo) mají místo „normal/holofoil“ tisk Unlimited a dražší 1. edici.
  const vintage = ["unlimited-holofoil", "unlimited", "1st-edition-holofoil", "1st-edition"];
  const out = {
    eur: num(cm.trend) ?? num(cm.avg) ?? num(cm["trend-holo"]) ?? num(cm["avg-holo"]),
    eurReverse: num(cm["trend-holo"]) ?? num(cm["avg-holo"]),
    usd: ["holofoil", "normal", ...vintage].map(market).find((v) => v !== undefined),
    usdReverse: market("reverse-holofoil") ?? market("reverseHolofoil"),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

/**
 * Průměry Cardmarketu za 7 a 30 dní ke stejnému provedení jako `eur` / `eurReverse` výše.
 * Zvlášť, ať nejsou v prices.json: potřebuje je jen album Moje karty.
 */
export function parseTcgdexAverages(pricing) {
  const cm = pricing?.cardmarket ?? {};
  // bez ceny normálního provedení se `eur` bere z holo, průměr tedy taky
  const main = num(cm.trend) ?? num(cm.avg) ? "" : "-holo";
  const out = {
    eur7: num(cm[`avg7${main}`]),
    eur30: num(cm[`avg30${main}`]),
    eurReverse7: num(cm["avg7-holo"]),
    eurReverse30: num(cm["avg30-holo"]),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}
