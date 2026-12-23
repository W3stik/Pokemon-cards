// Čísla a částky na obrazovkách Moje karty.
import { locale } from "../../i18n";
import { formatEur, formatUsd } from "../../prices";

const signed = (options: Intl.NumberFormatOptions) => {
  const format = new Intl.NumberFormat(locale, { ...options, signDisplay: "exceptZero" });
  // opravdové minus: spojovník je vedle velkého plus skoro neviditelný
  return (value: number) => format.format(value).replace("-", "−");
};

/** Rozdíl se znaménkem: „+4,20 €“, „−8 %“. Směr nese znaménko, barva ho jen opakuje. */
export const signedEur = signed({ style: "currency", currency: "EUR" });
const wholeEur = signed({ style: "currency", currency: "EUR", maximumFractionDigits: 0 });
/** Od stovky výš bez centů, do úzkého sloupce by se nevešly. */
export const shortEur = (value: number) => (Math.abs(value) >= 100 ? wholeEur(value) : signedEur(value));
const percent = signed({ style: "percent", maximumFractionDigits: 0 });
/** Pohyb v procentech; do půl procenta prázdný. */
export const signedPercent = (ratio: number) => (Math.abs(ratio) < 0.005 ? "" : percent(ratio));

/** Jedna cena: Cardmarket, jinak TCGplayer, jinak nic. */
export const onePrice = (price: { eur?: number; usd?: number }) =>
  price.eur !== undefined ? formatEur(price.eur) : price.usd !== undefined ? formatUsd(price.usd) : "";

/** Číslo karty bez úvodních nul („057“ → „57“), stejně jako v albu balíčků. */
export const shortNumber = (number: string) => number.replace(/^0+(?=\d+$)/, "");

const collator = new Intl.Collator("en", { numeric: true });
/** Pořadí v sadě podle čísla; seznam skeneru má „SM100“ před „SM11“. */
export const byNumber = (a: { card?: { number: string } }, b: { card?: { number: string } }) =>
  collator.compare(a.card?.number ?? "", b.card?.number ?? "");
