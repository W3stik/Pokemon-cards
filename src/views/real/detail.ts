// Detail skutečné karty: velký obrázek, kusy a ceny podle provedení, pohyb ceny.
import { t } from "../../i18n";
import { formatEur, formatUsd, variantPrice } from "../../prices";
import { cachedInfo, cardInfo, isFresh } from "../../scan/cardInfo";
import type { ScanIndex } from "../../scan/db";
import { priceChange } from "../../scan/priceMove";
import { addReal, realCounts, subscribe } from "../../store";
import type { Variant } from "../../types";
import { h } from "../../ui/dom";
import { icon } from "../../ui/icons";
import { num } from "../../ui/kit";
import { openModal } from "../../ui/modal";
import { shortNumber, signedPercent } from "./format";
import { realArt } from "./tile";

const VARIANTS: Extract<Variant, "normal" | "reverse">[] = ["normal", "reverse"];

/** Řádek jednoho provedení: cena vlevo, ubrat a přidat vpravo. */
function printRow(id: string, variant: (typeof VARIANTS)[number]) {
  const eur = h("span", { class: "t-fig" });
  const usd = h("span", { class: "real-print__usd" });
  const count = h("span", { class: "stepper__count", role: "status" });
  const label = t.cards[variant];
  const step = (by: 1 | -1) =>
    h(
      "button",
      { class: "btn btn--icon", type: "button", "aria-label": `${by > 0 ? t.cards.more : t.cards.less}, ${label}`, onclick: () => addReal(id, variant, by) },
      icon(by > 0 ? "plus" : "minus"),
    );
  const less = step(-1);
  const more = step(1);
  const stepper = h("div", { class: "stepper", role: "group", "aria-label": label }, less, count, more);
  const el = h("li", { class: "real-print" }, h("h3", null, label), h("p", { class: "real-print__price" }, eur, usd), stepper);
  const update = (loading: boolean) => {
    const info = cachedInfo(id);
    const have = realCounts(id)[variant] ?? 0;
    // provedení, které nevyšlo, nejde přidat; dřív přidaný kus jde odebrat
    const printed = variant === "normal" || info?.reverse !== false;
    const price = printed || have ? variantPrice(info?.price, variant) : {};
    eur.textContent = price.eur !== undefined ? formatEur(price.eur) : "";
    usd.textContent = price.usd !== undefined ? formatUsd(price.usd) : "";
    if (price.eur === undefined && price.usd === undefined) usd.textContent = !printed ? t.cards.notPrinted : loading ? t.cards.priceLoading : t.cards.noPrice;
    count.textContent = String(have);
    less.disabled = have === 0;
    more.disabled = !printed;
    stepper.hidden = !printed && have === 0;
  };
  return { el, update };
}

export function openRealCard(index: ScanIndex, id: string) {
  const card = index.byId.get(id);
  const name = card?.name ?? id;
  const prints = VARIANTS.map((v) => printRow(id, v));
  const move = h("section", { class: "real-move", hidden: true });
  const failed = h("p", { class: "t-note", hidden: true }, t.cards.priceFailed);
  let loading = !isFresh(cachedInfo(id));

  const render = () => {
    prints.forEach((p) => p.update(loading));
    const { normal, reverse } = realCounts(id);
    const variant: Variant = !normal && reverse ? "reverse" : "normal";
    const change = priceChange(cachedInfo(id), variant);
    move.hidden = !change;
    if (!change) return;
    const figure = (label: string, value: number | undefined) =>
      value === undefined ? null : h("div", null, h("dt", null, label), h("dd", { class: "t-fig" }, formatEur(value)));
    const percent = signedPercent(change.ratio);
    move.replaceChildren(
      h("h3", null, variant === "reverse" ? `${t.priceMove.title}, ${t.cards.reverse}` : t.priceMove.title),
      h("p", { class: change.diff > 0 && percent ? "is-up" : "" }, percent ? t.priceMove.total(percent) : t.priceMove.same),
      h("dl", { class: "real-figures" }, figure(t.priceMove.now, change.now), figure(t.priceMove.average7, change.average7), figure(t.priceMove.average30, change.average)),
    );
  };
  render();

  const body = h(
    "div",
    { class: "real-detail" },
    card ? realArt(card, realCounts(id).normal || !realCounts(id).reverse ? "normal" : "reverse", "high") : null,
    h(
      "div",
      { class: "real-detail__info" },
      h(
        "div",
        { class: "real-detail__head" },
        card ? num(shortNumber(card.number)) : null,
        h(
          "div",
          null,
          h("h2", null, name),
          card
            ? h("p", { class: "t-note" }, h("a", { class: "link", href: `#/cards/${card.setId}` }, card.setName), card.year ? `, ${card.year}` : "")
            : h("p", { class: "t-note" }, t.cards.unknown),
        ),
      ),
      h("ul", { class: "real-prints" }, ...prints.map((p) => p.el)),
      failed,
      move,
    ),
  );
  openModal(body, "modal__box--real");
  void cardInfo(id).then((info) => {
    loading = false;
    failed.hidden = isFresh(info);
    if (body.isConnected) render();
  });
  const off = subscribe(() => (body.isConnected ? render() : off()));
}
