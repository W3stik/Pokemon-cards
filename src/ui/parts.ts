// Drobné prvky společné více obrazovkám (odkaz zpět, ukazatel postupu, řádek čísel, prázdný stav).
import { t } from "../i18n";
import { formatEur, formatUsd, type PriceTotal } from "../prices";
import { h } from "./dom";
import { icon, type IconName } from "./icons";
import { numberSlot } from "./kit/cards";

export const backLink = (href: string, label: string) => h("a", { class: "back", href }, icon("back"), label);

/** Nadpis podstránky v jednom řádku se šipkou zpět, vpravo případně tlačítko. */
export const titleRow = (href: string, backLabel: string, title: string, ...end: (Node | null)[]) =>
  h("header", { class: "title-row" }, h("a", { class: "title-row__back", href, "aria-label": backLabel }, icon("back")), h("h1", null, title), ...end);

/** Ukazatel postupu 0–1 (jen obrázek, číslo je vždy vedle něj v textu). */
export const progress = (value: number) =>
  h("div", { class: "progress", "aria-hidden": "true" }, h("div", { class: "progress__bar", style: `width: ${Math.min(1, value) * 100}%` }));

/** Řada čísel s popisky; `null` položky se vynechají. */
export const figures = (...items: ([label: string, value: string | Node] | null)[]) =>
  h(
    "dl",
    { class: "figures" },
    ...items.map((item) => item && h("div", null, h("dt", null, item[0]), h("dd", null, item[1]))),
  );

/**
 * Prázdná obrazovka z toho, co na ní bude: prázdné místo po balíčku, nebo díry na první karty.
 * Ostatní stavy (chyba, nic nenalezeno) mají jen ikonu.
 */
export function emptyState(name: IconName, text: string, ...actions: (Node | null)[]) {
  const picture =
    name === "packs"
      ? h("div", { class: "empty__pack", "aria-hidden": "true" })
      : name === "album" || name === "cards"
        ? h("div", { class: "empty__slots", "aria-hidden": "true" }, ...[1, 2, 3].map((n) => numberSlot(n)))
        : h("span", { class: "empty__icon" }, icon(name));
  return h("div", { class: "empty" }, picture, h("p", null, text), ...actions);
}

/**
 * Hodnota karet jako hlavní číslo obrazovky: velké eura (Cardmarket), menší dolary (TCGplayer).
 * Měna, ve které žádná karta cenu nemá, se vynechá.
 */
export function valueBlock(label: string) {
  const main = h("strong", null, "…");
  const other = h("span", { class: "value__other" });
  const el = h("div", { class: "value" }, h("span", { class: "value__label" }, label), main, other);
  const show = (total: PriceTotal) => {
    const eur = total.eur !== undefined && formatEur(total.eur);
    const usd = total.usd !== undefined && formatUsd(total.usd);
    main.textContent = eur || usd || "–";
    other.textContent = eur && usd ? `Cardmarket · TCGplayer ${usd}` : eur ? "Cardmarket" : usd ? "TCGplayer" : t.prices.unavailable;
  };
  return { el, show };
}

/** Řádek seznamu akcí (nastavení, účet): ikona a popis, celý řádek je tlačítko. */
export const listRow = (name: IconName, label: string, onclick: (e: Event) => void, danger = false) =>
  h("button", { class: `list-row${danger ? " list-row--danger" : ""}`, onclick }, icon(name), label);
