// Ruční přidání (#/cards/add): hledání ve všech kartách, které aplikace zná, a přidávání jedné
// za druhou. Adresa může říct, odkud se přišlo: „add:scan“ ze skeneru, „add:<id sady>“ ze sady.
import { t } from "../../i18n";
import { cardInfo } from "../../scan/cardInfo";
import type { ScanCard, ScanIndex } from "../../scan/db";
import { searchCards } from "../../scan/realSets";
import { addReal, realCounts, subscribe } from "../../store";
import type { Variant } from "../../types";
import { h } from "../../ui/dom";
import { num, segment } from "../../ui/kit";
import { backLink, emptyState } from "../../ui/parts";
import { shortNumber } from "./format";
import { realArt } from "./tile";

const LIMIT = 60;
type Print = Extract<Variant, "normal" | "reverse">;

const printed = (name: string, variant: Print) => (variant === "reverse" ? `${name}, ${t.cards.reverse}` : name);

export function renderAdd(root: HTMLElement, index: ScanIndex, from = "") {
  const set = index.file.sets.find((s) => s.id === from);
  const prefix = set ? `${set.name} ` : "";
  let variant: Print = "normal";
  /** Přidané karty od první; Vrátit bere od poslední. */
  const added: { card: ScanCard; variant: Print }[] = [];

  const search = h("input", {
    type: "search",
    value: prefix,
    placeholder: t.realSets.searchPlaceholder,
    "aria-label": t.album.search,
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
    enterkeyhint: "search",
  });
  const status = h("p", { class: "add-status__text", role: "status" });
  const undo = h("button", { class: "btn", type: "button", hidden: true, onclick: () => revert() }, t.scan.undo);
  const results = h("ul", { class: "add-list" });
  const rest = h("div");
  /** Počty u karet, které jsou právě ve výsledcích. */
  let counts: (() => void)[] = [];
  let found = { cards: [] as ScanCard[], total: 0 };

  const say = (note = "") => {
    const last = added[added.length - 1];
    status.textContent = note || (last ? t.realSets.added(printed(last.card.name, last.variant)) : found.total ? t.common.cards(found.total) : "");
    status.classList.toggle("is-added", !!last || !!note);
    undo.hidden = !last;
    undo.textContent = added.length > 1 ? t.realSets.undoCount(added.length) : t.scan.undo;
  };
  const revert = () => {
    const last = added.pop();
    if (!last) return;
    addReal(last.card.id, last.variant, -1);
    say(t.realSets.reverted(printed(last.card.name, last.variant)));
    if (undo.hidden) search.focus();
  };
  const add = async (card: ScanCard, button?: HTMLButtonElement) => {
    let as = variant;
    if (as === "reverse") {
      // z obrázku se nepozná, jestli karta jako reverse holo vyšla; to ví jen TCGdex
      if (button) button.disabled = true;
      const info = await cardInfo(card.id);
      if (button) button.disabled = false;
      if (!root.isConnected) return;
      if (info?.reverse === false) as = "normal";
    }
    addReal(card.id, as);
    added.push({ card, variant: as });
    say(as !== variant ? t.realSets.addedNoReverse(card.name) : "");
  };

  const row = (card: ScanCard) => {
    const have = h("span", { class: "add-row__have" });
    const button = h("button", { class: "btn", type: "button", "aria-label": `${t.realSets.add} ${card.name}, ${card.number}, ${card.setName}`, onclick: () => add(card, button) }, t.realSets.add);
    counts.push(() => {
      const { normal = 0, reverse = 0 } = realCounts(card.id);
      have.textContent = normal + reverse ? t.realSets.have(normal, reverse) : "";
    });
    return h(
      "li",
      { class: "add-row" },
      realArt(card),
      h("div", { class: "add-row__about" }, h("h3", null, card.name), h("p", null, num(shortNumber(card.number)), h("span", { class: "t-note" }, `${card.setName}, ${card.year}`)), have),
      button,
    );
  };
  const draw = () => {
    const query = search.value;
    found = searchCards(index, query, LIMIT);
    counts = [];
    results.replaceChildren(...found.cards.map(row));
    counts.forEach((update) => update());
    rest.replaceChildren(
      ...(!query.trim()
        ? [emptyState("cards", `${t.realSets.searchIntro} ${t.realSets.searchHint}`)]
        : found.total === 0
          ? [emptyState("search", t.realSets.noResults)]
          : found.total > found.cards.length
            ? [h("p", { class: "t-note add-more" }, `${t.realSets.shown(found.cards.length, found.total)}. ${t.realSets.narrow}`)]
            : []),
    );
    if (!added.length) say();
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => root.isConnected && draw(), 80);
  });
  // po přidané kartě se další píše rovnou přes starý text (jméno sady zůstane)
  search.addEventListener("focus", () => {
    if (added.length) search.setSelectionRange(prefix && search.value.startsWith(prefix) ? prefix.length : 0, search.value.length);
  });
  search.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    clearTimeout(timer);
    draw();
    if (found.total !== 1) return;
    void add(found.cards[0]);
    search.select();
  });

  root.classList.add("real", "real--add");
  root.append(
    from === "scan" ? backLink("#/scan", t.app.tabs.scan) : set ? backLink(`#/cards/${set.id}`, set.name) : backLink("#/cards", t.cards.title),
    h("h1", null, t.realSets.addByHand),
    h(
      "div",
      { class: "add-bar" },
      h("div", { class: "field" }, search),
      segment<Print>(
        t.cards.print,
        [
          { value: "normal", label: t.cards.normal },
          { value: "reverse", label: t.cards.reverse },
        ],
        variant,
        (next) => (variant = next),
      ),
      h("div", { class: "add-status" }, status, undo),
    ),
    h("div", { class: "real__main" }, results, rest),
  );
  draw();
  search.focus({ preventScroll: true });
  search.setSelectionRange(search.value.length, search.value.length);
  const off = subscribe(() => (root.isConnected ? counts.forEach((update) => update()) : off()));
}
