// Detail karty: karta ve 3D, číslo jako hlavní údaj, ceny a kusy podle provedení, dole sousední
// čísla sady (i ta, která chybí). Otevírá se z alba, přehledu balíčku i Síně slávy.
import { cardNumber, loadCards, setIdOfCard } from "../data";
import { locale, t } from "../i18n";
import { packProfile, printsOf, VARIANT_LABEL } from "../odds";
import { type CardPrice, formatEur, formatUsd, loadSetPrices, missingPrintPrice, tcgdexPrice, variantPrice } from "../prices";
import { countsFor, getState, totalCount } from "../store";
import { tradeCents } from "../trade";
import type { Card, SetInfo, Variant } from "../types";
import { h, sleep } from "../ui/dom";
import { card3dViewer } from "../ui/card3d";
import { preload } from "../ui/holo";
import { icon, type IconName } from "../ui/icons";
import { closeOnBack, trapFocus } from "../ui/history";
import { num, rarityMark } from "../ui/kit";
import { openModal } from "../ui/modal";
import { setStyle } from "../ui/theme";

const dayFmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

/** Karta ve 3D přes celou obrazovku (při otevírání balíčku podržením karty). */
export function openCardViewer(card: Card, variant: Variant) {
  openFullscreen(card, variant, false);
}

/** Karta ve 3D přes celou obrazovku. */
function openFullscreen(card: Card, variant: Variant, missing: boolean, style?: string) {
  const viewer = card3dViewer(card, variant, { missing });
  let closed = false;
  const finish = () => {
    if (closed) return false;
    closed = true;
    overlay.remove();
    document.removeEventListener("keydown", onKey, { capture: true });
    window.removeEventListener("hashchange", close);
    return true;
  };
  // Zpět zavře jen celou obrazovku, detail karty pod ní zůstane.
  const releaseHistory = closeOnBack(finish);
  const close = () => {
    if (finish()) releaseHistory();
  };
  // Esc a Tab patří jen tomuto oknu, ne detailu karty pod ním.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopImmediatePropagation();
      close();
    } else if (e.key === "Tab") {
      e.stopImmediatePropagation();
      focusTrap(e);
    }
  };
  const overlay = h(
    "div",
    { class: `viewer${style ? " themed" : ""}`, style, role: "dialog", "aria-modal": "true", "aria-label": t.card.in3d(card.name) },
    h("h2", { class: "viewer__title" }, num(cardNumber(card)), card.name),
    viewer.el,
    h("p", { class: "t-note" }, t.card.hint3d),
    h(
      "div",
      { class: "card3d-controls" },
      h("button", { class: "btn", onclick: () => viewer.flip() }, icon("flip"), t.card.flip),
      h("button", { class: "btn", onclick: () => viewer.reset() }, icon("reset"), t.card.resetView),
      h("button", { class: "btn btn--primary", onclick: close }, t.common.close),
    ),
  );
  const focusTrap = trapFocus(overlay);
  // Esc zavře nejdřív celou obrazovku, ne detail karty pod ní.
  document.addEventListener("keydown", onKey, { capture: true });
  // přechod na jinou obrazovku zavře i celoobrazovkový prohlížeč
  window.addEventListener("hashchange", close);
  document.body.append(overlay);
}

const tool = (name: IconName, label: string, onclick: () => void) => h("button", { class: "btn", type: "button", onclick }, icon(name), label);

/**
 * Ceny a kusy: sloupce Cardmarket, TCGplayer a Ve sbírce, řádek za každé provedení karty.
 * Prvky vzniknou hned, `show` do nich jen doplní ceny, takže nic neposkočí.
 */
function priceTable(card: Card, set: SetInfo) {
  const counts = countsFor(card.id);
  const possible = printsOf(packProfile(set.id), card.rarity);
  const prints = (Object.keys(VARIANT_LABEL) as Variant[]).filter((v) => counts[v] || possible.includes(v));
  const single = prints.length === 1;
  const rows = prints.map((variant) => {
    const count = counts[variant] ?? 0;
    const eur = h("td", null, "…");
    const usd = h("td", null, "…");
    const el = h(
      "tr",
      { class: count ? "" : "is-missing" },
      single ? null : h("th", { scope: "row" }, VARIANT_LABEL[variant]),
      eur,
      usd,
      h("td", null, count ? t.kit.copies(count) : t.kit.missing),
    );
    return { variant, eur, usd, el };
  });
  const el = h(
    "table",
    { class: `detail__prices${single ? " detail__prices--single" : ""}` },
    h(
      "thead",
      null,
      h(
        "tr",
        null,
        single ? null : h("th", { scope: "col" }, h("span", { class: "visually-hidden" }, t.card.print)),
        ...["Cardmarket", "TCGplayer", t.card.inCollection].map((label) => h("th", { scope: "col" }, label)),
      ),
    ),
    h("tbody", null, ...rows.map((r) => r.el)),
  );
  const show = (price: CardPrice | undefined) => {
    for (const { variant, eur, usd } of rows) {
      // Bez vlastní ceny provedení se cena normální karty za něj nevydává (jen když ho hráč má,
      // počítá se s ní i v hodnotě sbírky).
      const p = (counts[variant] ? variantPrice : missingPrintPrice)(price, variant);
      eur.textContent = formatEur(p.eur);
      usd.textContent = formatUsd(p.usd);
    }
  };
  return { el, show };
}

/** Obsah detailu jedné karty; `showPrices` pak dotáhne ceny. `print` = provedení, které má být vidět (když ho hráč má). */
function detail(card: Card, set: SetInfo, print?: Variant) {
  const owned = Object.keys(countsFor(card.id)) as Variant[];
  const missing = owned.length === 0;
  const since = getState().firstSeen[card.id];
  // Jinak ve 3D ukážeme nejlepší vlastněné provedení (reverse / vzorované holo má přednost).
  const variant = print && owned.includes(print) ? print : owned.find((v) => v !== "normal") ?? "normal";
  const viewer = card3dViewer(card, variant, { missing });
  const table = priceTable(card, set);
  const source = h("p", { class: "t-note detail__source" });
  const trade = missing ? h("a", { class: "btn btn--primary detail__trade", href: `#/trade/${card.id}` }, t.trade.open) : null;

  const el = h(
    "div",
    { class: `detail${missing ? " detail--missing" : ""}` },
    h("div", { class: "detail__card" }, viewer.el),
    h(
      "div",
      { class: "detail__info" },
      h(
        "div",
        { class: "detail__who" },
        num(cardNumber(card)),
        h(
          "div",
          null,
          h("h2", null, card.name),
          h("p", null, rarityMark(card.rarity, !missing), `${card.rarity}${card.printedRarity ? t.card.printedAs(card.printedRarity) : ""}`),
          h("p", null, `${set.name}, ${cardNumber(card)}${card.prefix ? "" : `/${set.printedTotal}`}`),
        ),
      ),
      table.el,
      trade,
      h(
        "div",
        { class: "detail__tools" },
        tool("flip", t.card.flip, () => viewer.flip()),
        tool("reset", t.card.resetView, () => viewer.reset()),
        tool("expand", t.card.fullscreen, () => openFullscreen(card, variant, missing, setStyle(set.id))),
      ),
      h(
        "p",
        { class: "t-note" },
        since && !missing ? `${t.card.since(dayFmt.format(since))} ` : "",
        `${[card.supertype, ...card.subtypes, card.hp && `${card.hp} HP`, ...card.types].filter(Boolean).join(", ")}. `,
        card.artist ? t.card.illustrator(card.artist) : "",
      ),
      source,
    ),
  );

  const showPrice = (price: CardPrice | undefined) => {
    table.show(price);
    const known = price && (price.eur !== undefined || price.usd !== undefined);
    const updated = price?.updated ? new Date(price.updated) : null;
    const link = (label: string, href?: string) => (href ? h("a", { class: "link", href, target: "_blank", rel: "noopener" }, label) : "");
    source.replaceChildren(
      known ? t.card.source("TCGdex", updated && !Number.isNaN(updated.getTime()) ? dayFmt.format(updated) : undefined) : t.card.noPrice,
      h("span", { class: "detail__links" }, link("Cardmarket", price?.cardmarketUrl), link("TCGplayer", price?.tcgplayerUrl)),
    );
  };
  const showPrices = async () => {
    // Nejdřív uložené ceny, pak je zkusíme nahradit živými z TCGdex.
    const stored = (await loadSetPrices([setIdOfCard(card.id)]))[card.id];
    showPrice(stored);
    // směna počítá s uloženou cenou; bez ní by odkaz vedl jen k hlášce, že to nejde
    if (trade && tradeCents(card, "normal", stored) === null) trade.replaceWith(h("p", { class: "t-note" }, t.trade.errors.no_price));
    // při listování sousedními čísly se na živou cenu ptáme, až hráč u karty zůstane
    await sleep(350);
    if (!el.isConnected) return;
    const live = await tcgdexPrice(card, set.name);
    if (live && (live.eur !== undefined || live.usd !== undefined)) showPrice({ ...stored, ...live });
  };
  return { el, showPrices };
}

export function openCardModal(card: Card, set: SetInfo, print?: Variant) {
  const view = h("div");
  const side = (step: -1 | 1) => h("button", { class: `near__card${step > 0 ? " near__card--next" : ""}`, type: "button", hidden: true, onclick: () => go(step) });
  const previous = side(-1);
  const next = side(1);
  const near = h("nav", { class: "near", "aria-label": t.card.neighbours }, previous, next);
  let list: Card[] = [];
  let at = -1;

  const label = (button: HTMLButtonElement, neighbour: Card | undefined, word: string) => {
    button.hidden = !neighbour;
    if (!neighbour) return;
    const count = totalCount(neighbour.id);
    const state = count ? t.kit.copies(count) : t.kit.missing;
    button.classList.toggle("near__card--missing", !count);
    button.setAttribute("aria-label", `${word}: ${cardNumber(neighbour)}, ${neighbour.name}, ${state}`);
    button.replaceChildren(num(cardNumber(neighbour)), h("span", null, h("span", null, neighbour.name), h("span", null, state)));
  };
  const show = (shown: Card, print?: Variant) => {
    const content = detail(shown, set, print);
    view.replaceChildren(content.el);
    const box = view.closest(".modal__box");
    if (box) box.scrollTop = 0;
    at = list.findIndex((c) => c.id === shown.id);
    label(previous, list[at - 1], t.card.previous);
    label(next, at < 0 ? undefined : list[at + 1], t.card.next);
    void content.showPrices().catch(() => undefined);
    void preload([list[at - 1], list[at + 1]].flatMap((c) => c?.img ?? []));
  };
  const go = (step: -1 | 1) => {
    const to = at < 0 ? undefined : list[at + step];
    if (!to) return;
    show(to);
    // na konci seznamu tlačítko zmizí, klávesnice pokračuje na druhém
    if (step > 0 && next.hidden) previous.focus();
    if (step < 0 && previous.hidden) next.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!view.isConnected) return document.removeEventListener("keydown", onKey);
    // nad detailem může být celá obrazovka, ta má šipky pro sebe
    if (document.querySelector(".viewer") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") go(-1);
    else if (e.key === "ArrowRight") go(1);
  };

  show(card, print);
  openModal(h("div", { class: "detail-sheet" }, view, near), "modal__box--card themed", setStyle(set.id));
  document.addEventListener("keydown", onKey);
  // sousední čísla podle seznamu sady (včetně karet podsady, ty jsou ve stejném souboru)
  void loadCards(set.id)
    .then((cards) => {
      list = cards;
      at = cards.findIndex((c) => c.id === card.id);
      if (at < 0) return near.remove();
      label(previous, cards[at - 1], t.card.previous);
      label(next, cards[at + 1], t.card.next);
    })
    .catch(() => near.remove());
}
