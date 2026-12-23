import { cardNumber, setIdOfCard } from "../data";
import { locale, t } from "../i18n";
import { hasReverse, packProfile, rarityInfo, VARIANT_LABEL } from "../odds";
import { type CardPrice, formatEur, formatUsd, loadSetPrices, tcgdexPrice } from "../prices";
import { countsFor, getState } from "../store";
import type { Card, SetInfo, Variant } from "../types";
import { h } from "../ui/dom";
import { card3dViewer } from "../ui/card3d";
import { icon, type IconName } from "../ui/icons";
import { closeOnBack, trapFocus } from "../ui/history";
import { openModal } from "../ui/modal";
import { setStyle } from "../ui/theme";

const dayFmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

function priceBlock(price: CardPrice | undefined, reverse: boolean): HTMLElement {
  if (!price || (price.eur === undefined && price.usd === undefined)) {
    return h("p", { class: "muted" }, t.card.noPrice);
  }
  // Sloupec pro reverse holo, jen když jeho cenu trh uvádí a karta v tomhle provedení existuje
  // (Cardmarket má „holo“ cenu i u karet Base Set, kde žádné reverse nebylo).
  const showReverse = reverse && (price.eurReverse !== undefined || price.usdReverse !== undefined);
  const row = (label: string, normal: string, reverse: string) =>
    h("tr", null, h("th", null, label), h("td", null, normal), showReverse ? h("td", null, reverse) : null);
  const updated = price.updated ? new Date(price.updated) : null;
  return h(
    "div",
    null,
    h(
      "table",
      { class: "prices" },
      showReverse ? h("thead", null, h("tr", null, h("td"), h("th", null, VARIANT_LABEL.normal), h("th", null, "Reverse"))) : null,
      h(
        "tbody",
        null,
        row("Cardmarket", formatEur(price.eur), formatEur(price.eurReverse)),
        row("TCGplayer", formatUsd(price.usd), formatUsd(price.usdReverse)),
      ),
    ),
    h(
      "p",
      { class: "muted small" },
      t.card.source("TCGdex", updated && !Number.isNaN(updated.getTime()) ? dayFmt.format(updated) : undefined),
      price.cardmarketUrl ? h("a", { href: price.cardmarketUrl, target: "_blank", rel: "noopener" }, "Cardmarket") : null,
      price.cardmarketUrl && price.tcgplayerUrl ? " · " : null,
      price.tcgplayerUrl ? h("a", { href: price.tcgplayerUrl, target: "_blank", rel: "noopener" }, "TCGplayer") : null,
    ),
  );
}

/** Karta ve 3D přes celou obrazovku (při otevírání balíčku podržením karty). */
export function openCardViewer(card: Card, variant: Variant) {
  openFullscreen(card, variant, false);
}

/** Karta ve 3D přes celou obrazovku. */
function openFullscreen(card: Card, variant: Variant, missing: boolean) {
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
    { class: "viewer", role: "dialog", "aria-modal": "true", "aria-label": t.card.in3d(card.name) },
    h("h2", { class: "viewer__title" }, card.name),
    viewer.el,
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

const tool = (name: IconName, label: string, onclick: () => void) => h("button", { class: "tool", onclick }, h("span", null, icon(name)), label);

export function openCardModal(card: Card, set: SetInfo) {
  const info = rarityInfo(card.rarity);
  const counts = countsFor(card.id);
  const owned = Object.entries(counts) as [Variant, number][];
  const total = owned.reduce((n, [, c]) => n + c, 0);
  const firstSeen = getState().firstSeen[card.id];
  const priceSlot = h("div", null, h("p", { class: "muted" }, t.card.loadingPrices));

  // Ve 3D ukážeme nejlepší vlastněné provedení (reverse / vzorované holo má přednost).
  const variant = owned.find(([v]) => v !== "normal")?.[0] ?? "normal";
  const viewer = card3dViewer(card, variant, { missing: total === 0 });

  const content = h(
    "div",
    { class: "card-detail", style: `--rc: ${info.color}` },
    h(
      "div",
      { class: "card-detail__card" },
      viewer.el,
      h(
        "div",
        { class: "card-detail__tools" },
        tool("flip", t.card.flip, () => viewer.flip()),
        tool("reset", t.card.resetView, () => viewer.reset()),
        tool("expand", t.card.fullscreen, () => openFullscreen(card, variant, total === 0)),
      ),
      h("p", { class: "card-detail__hint muted small" }, t.card.hint3d),
    ),
    h(
      "div",
      { class: "card-detail__info" },
      h("p", { class: "rarity" }, `${card.rarity}${card.printedRarity ? t.card.printedAs(card.printedRarity) : ""}`),
      h("h2", null, card.name),
      h("p", { class: "muted" }, t.card.number(set.name, `${cardNumber(card)}${card.prefix ? "" : `/${set.printedTotal}`}`)),
      h("h3", null, t.card.marketPrice),
      priceSlot,
      h("h3", null, t.card.inCollection),
      total
        ? h(
            "table",
            { class: "prices" },
            h(
              "tbody",
              null,
              ...owned.map(([v, c]) => h("tr", null, h("th", null, VARIANT_LABEL[v]), h("td", null, `${c}×`))),
              total > 1 ? h("tr", null, h("th", null, t.card.total), h("td", null, `${total}×${t.card.dupes(total - 1)}`)) : null,
            ),
          )
        : h("p", { class: "muted" }, t.card.notOwned),
      firstSeen ? h("p", { class: "muted small" }, t.card.firstSeen(dateFmt.format(firstSeen))) : null,
      h(
        "p",
        { class: "card-detail__facts muted small" },
        [card.supertype, ...card.subtypes].join(" · "),
        card.hp ? ` · ${card.hp} HP` : "",
        card.types.length ? ` · ${card.types.join(", ")}` : "",
        card.artist ? t.card.illustrator(card.artist) : "",
      ),
    ),
  );
  openModal(content, "modal__box--card themed", setStyle(set.id));

  // Nejdřív ukážeme uložené ceny, pak je zkusíme nahradit živými z TCGdex.
  const reverse = hasReverse(packProfile(set.id), card.rarity);
  loadSetPrices([setIdOfCard(card.id)])
    .then(async (prices) => {
      const stored = prices[card.id];
      if (stored) priceSlot.replaceChildren(priceBlock(stored, reverse));
      const live = await tcgdexPrice(card, set.name);
      const hasValue = (p?: CardPrice) => p && (p.eur !== undefined || p.usd !== undefined);
      priceSlot.replaceChildren(priceBlock(hasValue(live) ? { ...stored, ...live } : stored, reverse));
    })
    .catch(() => priceSlot.replaceChildren(priceBlock(undefined, reverse)));
}
