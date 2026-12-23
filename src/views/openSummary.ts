// Přehled otevřeného balíčku (nebo více balíčků naráz): karty, nové do sbírky, hodnota.
import { t } from "../i18n";
import { rarityInfo, VARIANT_LABEL } from "../odds";
import { addPrice, type CardPrice, formatEur, formatUsd, loadSetPrices, type PriceTotal, sortValue, variantPrice } from "../prices";
import { setIdOfCard } from "../data";
import { collectionKey } from "../store";
import type { PulledCard, SetInfo } from "../types";
import { clear, h } from "../ui/dom";
import { cardEl } from "../ui/holo";
import { tearStrip } from "../ui/kit";
import { valueBlock } from "../ui/parts";
import { unlockAudio } from "../ui/sfx";
import { openCardModal } from "./cardModal";

export interface SummaryContext {
  stage: HTMLElement;
  controls: HTMLElement;
  set: SetInfo;
  /** Přehrávání god packu ze Síně slávy: karty se do sbírky nepřidávají. */
  replay: boolean;
  /** Kolik balíčků sady ještě zbývá. */
  left(): number;
  /** Další balíček (nebo znovu přehrát). */
  next(): void;
  setKeys(handler: (e: KeyboardEvent) => boolean): void;
}

/** Stejné karty ve stejném provedení pohromadě. */
interface Entry {
  pulled: PulledCard;
  count: number;
}

const priceSetIds = (cards: PulledCard[]) => [...new Set(cards.map((c) => setIdOfCard(c.card.id)))];

/**
 * Vykreslí přehled. Každá karta (dlaždice i ta nejlepší nahoře) má v `data-key` klíč
 * sbírky, podle něj na ni v openFinale.ts přiletí karta z balíku. Vrácený slib se splní,
 * až jsou doplněné ceny: ty můžou při shodě rarit změnit, která karta je nejlepší.
 */
export function showSummary(ctx: SummaryContext, cards: PulledCard[], fresh: Set<string>, packs: number, godPacks: number): Promise<void> {
  clear(ctx.stage);
  clear(ctx.controls);

  // Stejné karty ve stejném provedení se seskupí (×N). U jednoho balíčku
  // zůstává pořadí, v jakém karty padly, u více balíčků řadíme od nejvzácnější.
  const groups = new Map<string, Entry>();
  for (const pulled of cards) {
    const key = collectionKey(pulled.card.id, pulled.variant);
    const g = groups.get(key);
    if (g) g.count++;
    else groups.set(key, { pulled, count: 1 });
  }
  const entries = [...groups.values()];
  if (packs > 1) {
    entries.sort(
      (a, b) =>
        rarityInfo(b.pulled.card.rarity).rank - rarityInfo(a.pulled.card.rarity).rank ||
        a.pulled.card.number - b.pulled.card.number,
    );
  }
  const hits = entries.filter((e) => rarityInfo(e.pulled.card.rarity).hit);

  const value = valueBlock(t.open.packValue);
  const best = h("div", { class: "summary__best" });
  const grid = h("div", { class: "summary__grid" });
  let prices: Record<string, CardPrice> = {};

  const price = ({ pulled }: Entry) => variantPrice(prices[pulled.card.id], pulled.variant);
  const priceText = (e: Entry) => {
    const p = price(e);
    return p.eur !== undefined ? formatEur(p.eur) : p.usd !== undefined ? formatUsd(p.usd) : "";
  };
  const rank = (e: Entry) => rarityInfo(e.pulled.card.rarity).rank;
  /** Nejlepší karta: nejvzácnější, při shodě nejdražší. */
  const top = () => entries.reduce((a, b) => (rank(b) - rank(a) || sortValue(price(b)) - sortValue(price(a))) > 0 ? b : a);
  const keyOf = ({ pulled }: Entry) => collectionKey(pulled.card.id, pulled.variant);
  const isNew = (e: Entry) => fresh.has(keyOf(e));
  /** Vykreslené ceny: doplňují se do hotových prvků, překreslení by přerušilo přílet karet. */
  const priceEls = new Map<Entry, HTMLElement>();
  const priceEl = (e: Entry, tag: "span" | "strong", cls: string) => {
    const el = h(tag, { class: cls }, priceText(e));
    priceEls.set(e, el);
    return el;
  };

  const tile = (e: Entry) => {
    const { pulled, count } = e;
    const info = rarityInfo(pulled.card.rarity);
    return h(
      "button",
      { class: "summary__item", "data-key": keyOf(e), onclick: () => openCardModal(pulled.card, ctx.set) },
      cardEl(pulled.card, pulled.variant),
      count > 1 ? h("span", { class: "count-badge" }, `×${count}`) : null,
      isNew(e) || pulled.variant !== "normal"
        ? h(
            "div",
            { class: "tile-flags" },
            isNew(e) ? h("span", { class: "badge badge--new" }, t.common.newCard) : null,
            pulled.variant !== "normal" ? h("span", { class: "badge" }, VARIANT_LABEL[pulled.variant]) : null,
          )
        : null,
      h(
        "div",
        { class: "tile-meta" },
        h("span", { class: "rarity", style: `--rc: ${info.color}` }, info.short),
        priceEl(e, "span", "tile-meta__price"),
      ),
    );
  };

  /** Nejlepší karta velká vedle svého jména, v záři své rarity. */
  const bestCard = (e: Entry) => {
    const { pulled, count } = e;
    const info = rarityInfo(pulled.card.rarity);
    const open = () => openCardModal(pulled.card, ctx.set);
    return [
      h("button", { class: "summary__best-card", "data-key": keyOf(e), "aria-label": pulled.card.name, onclick: open }, cardEl(pulled.card, pulled.variant)),
      h(
        "div",
        { class: "summary__best-info" },
        h("span", { class: "rarity", style: `--rc: ${info.color}` }, pulled.card.rarity),
        h("h3", null, pulled.card.name),
        priceEl(e, "strong", "summary__best-price"),
        h(
          "div",
          { class: "row" },
          isNew(e) ? h("span", { class: "badge badge--new" }, t.common.newCard) : null,
          pulled.variant !== "normal" ? h("span", { class: "badge" }, VARIANT_LABEL[pulled.variant]) : null,
          count > 1 ? h("span", { class: "badge" }, `×${count}`) : null,
        ),
      ),
    ];
  };

  let showAll = packs === 1;
  const toggle = h("button", { class: "btn" });
  let shownBest: Entry | undefined;
  const render = () => {
    const first = top();
    shownBest = first;
    priceEls.clear();
    best.style.setProperty("--rc", rarityInfo(first.pulled.card.rarity).color);
    best.replaceChildren(...bestCard(first));
    grid.replaceChildren(...(showAll ? entries : hits).filter((e) => e !== first).map(tile));
    if (!showAll && hits.length === 0) grid.append(h("p", { class: "muted" }, t.summary.noHits));
    toggle.textContent = showAll ? t.summary.onlyHits : t.summary.showAll(entries.length);
  };
  toggle.addEventListener("click", () => {
    showAll = !showAll;
    render();
  });
  render();

  ctx.stage.append(
    h(
      "div",
      { class: `summary${godPacks ? " summary--god" : ""}` },
      h(
        "div",
        { class: "summary__head" },
        h("h2", null, packs > 1 ? t.summary.openedPacks(packs) : godPacks ? "GOD PACK!" : t.summary.yourPack),
        packs > 1 && godPacks ? h("p", { class: "summary__god" }, t.summary.godInPacks(godPacks)) : null,
        h("p", { class: `muted${ctx.replay ? " summary__note" : ""}` }, ctx.replay ? t.summary.replayNote : t.summary.result(cards.length, fresh.size)),
        value.el,
      ),
      best,
      packs > 1
        ? h("div", { class: "summary__filter" }, h("span", { class: "muted" }, t.summary.hits(hits.reduce((n, e) => n + e.count, 0))), toggle)
        : null,
      grid,
    ),
  );

  // tlačítka otevírání jsou pod balíčkem: po klepnutí na ně by přehled začínal pod horní lištou
  window.scrollTo({ top: 0 });

  ctx.setKeys((e) => {
    if (e.key !== "Enter" || ctx.left() === 0) return false;
    unlockAudio();
    ctx.next();
    return true;
  });
  const next = () => (unlockAudio(), ctx.next());
  ctx.controls.className = "action-bar";
  ctx.controls.append(
    ctx.replay
      ? h("button", { class: "btn btn--primary", onclick: next }, t.summary.replayAgain)
      : ctx.left() > 0
        ? tearStrip({ label: t.kit.openNext, note: t.kit.left(ctx.left()), onopen: next }).el
        : h("a", { class: "btn btn--primary", href: "#/shop" }, t.summary.getMorePacks),
    ctx.replay
      ? h("a", { class: "btn", href: "#/stats" }, t.common.backToHall)
      : h("a", { class: "btn", href: `#/album/${ctx.set.id}` }, t.common.toAlbum),
  );

  return loadSetPrices(priceSetIds(cards)).then((loaded) => {
    prices = loaded;
    const sum: PriceTotal = {};
    for (const pulled of cards) addPrice(sum, variantPrice(loaded[pulled.card.id], pulled.variant));
    value.show(sum);
    if (top() !== shownBest) render();
    else for (const [e, el] of priceEls) el.textContent = priceText(e);
  });
}
