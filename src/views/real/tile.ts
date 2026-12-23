// Dlaždice skutečné karty: stejná kostra a styly jako cardTile v ui/kit, jen bez vzácnosti
// (tu seznam skeneru nezná) a s pohybem ceny vedle čísla.
import { t } from "../../i18n";
import { type CardPrice, variantPrice } from "../../prices";
import { cachedInfo } from "../../scan/cardInfo";
import type { ScanCard } from "../../scan/db";
import { priceChange } from "../../scan/priceMove";
import type { RealCard } from "../../scan/realSets";
import type { Variant } from "../../types";
import { h } from "../../ui/dom";
import { num, numberSlot } from "../../ui/kit";
import { onePrice, shortNumber, signedPercent } from "./format";

/** Provedení, podle kterého se karta ukazuje: normální, a když ho hráč nemá, reverse. */
export const mainVariant = (o: RealCard): Variant => (!o.counts.normal && o.counts.reverse ? "reverse" : "normal");

/** Obrázek skutečné karty ve stejném těle jako karty ze hry; reverse holo se leskne. */
export function realArt(card: ScanCard, variant: Variant = "normal", size: "low" | "high" = "low"): HTMLElement {
  return h(
    "span",
    { class: `pcard ${variant === "normal" ? "shine-none" : "shine-holo"} real-art` },
    h(
      "span",
      { class: "pcard__inner" },
      h("img", { class: "pcard__img", src: `${card.image}/${size}.webp`, alt: card.name, loading: size === "low" ? "lazy" : "eager", decoding: "async", draggable: "false" }),
      h("span", { class: "pcard__shine" }),
    ),
  );
}

export interface RealTile {
  el: HTMLButtonElement;
  /** Doplní počty, cenu a pohyb do hotové dlaždice. */
  update: (o: RealCard) => void;
}

export interface RealTileOptions {
  /** Co je pod číslem: sada (ve všech kartách), nebo jméno (uvnitř sady). */
  line: "set" | "name";
  onopen: (id: string) => void;
  /** Přibalená cena chybějící karty. */
  price?: CardPrice;
}

export function realTile(first: RealCard, opts: RealTileOptions): RealTile {
  const { card } = first;
  const number = card ? shortNumber(card.number) : "?";
  const name = card?.name ?? first.id;
  const move = h("span", { class: "tile__move" });
  const copies = h("span");
  const price = h("b", { class: "tile__price" });
  const prints = h("span", { class: "tile__sub" });
  const el = h("button", { class: "tile", type: "button", onclick: () => opts.onopen(first.id) });
  let shown = "";

  const update = (o: RealCard) => {
    const owned = o.total > 0;
    const variant = mainVariant(o);
    const key = owned ? variant : "missing";
    if (key !== shown) {
      shown = key;
      el.classList.toggle("tile--missing", !owned);
      if (owned)
        el.replaceChildren(
          card ? realArt(card, variant) : numberSlot(number, name),
          h("span", { class: "tile__row" }, num(number), move),
          h("span", { class: "tile__sub tile__line" }, opts.line === "set" ? (card?.setName ?? "") : name),
          h("span", { class: "tile__sub" }, copies, price),
          prints,
        );
      else el.replaceChildren(numberSlot(number, name), h("span", { class: "tile__sub" }, price));
    }
    const info = cachedInfo(o.id);
    const cost = onePrice(variantPrice(info?.price ?? (owned ? undefined : opts.price), variant));
    const change = owned ? priceChange(info, variant) : null;
    const moved = change ? signedPercent(change.ratio) : "";
    const reverse = o.counts.reverse ?? 0;
    const print = reverse === 0 ? "" : reverse === o.total ? t.cards.reverse : t.cards.reverseOf(reverse);
    price.textContent = cost;
    move.textContent = moved;
    move.classList.toggle("is-up", (change?.diff ?? 0) > 0);
    copies.textContent = t.kit.copies(o.total);
    prints.textContent = print;
    prints.hidden = !print;
    const label = [number, name, card?.setName, owned ? t.kit.copies(o.total) : t.kit.missing, print, cost, moved && t.priceMove.total(moved)];
    el.setAttribute("aria-label", label.filter(Boolean).join(", "));
  };
  update(first);
  return { el, update };
}

/**
 * Mřížka dlaždic. `show` nechá prvky na místě a jen je doplní; přeskládá je, až když se změní
 * výběr nebo pořadí, takže klepnutí ani označený prvek nezmizí s každou načtenou cenou.
 */
export function tileGrid(options: (o: RealCard) => RealTileOptions) {
  const el = h("div", { class: "card-grid real-grid" });
  const tiles = new Map<string, RealTile>();
  let order = "";
  const show = (cards: RealCard[]) => {
    const list = cards.map((o) => {
      let tile = tiles.get(o.id);
      if (tile) tile.update(o);
      else tiles.set(o.id, (tile = realTile(o, options(o))));
      return tile.el;
    });
    const next = cards.map((o) => o.id).join("|");
    if (next === order && list.length) return;
    order = next;
    el.replaceChildren(...list);
  };
  return { el, show };
}
