// Karta a její místo v seznamu sady: číslo, díra po chybějící kartě, dlaždice, skóre a ceny.
import { cardNumber } from "../../data";
import { t } from "../../i18n";
import { rarityInfo, VARIANT_LABEL } from "../../odds";
import { formatEur, formatUsd, type PriceTotal } from "../../prices";
import type { Card, Variant } from "../../types";
import { h } from "../dom";
import { cardEl } from "../holo";
import { rarityMark } from "./rarity";

/** Číslo jako tvar: čím víc znaků, tím užší písmo, takže každé vyplní zhruba stejné místo. */
export const num = (value: string | number) => h("span", { class: `num num--${Math.min(7, String(value).length)}` }, value);

/** Kolik ze sady hráč má, jako jedna klidná čára. Do seznamů; čísla vedle říká `score`, proto je jen na pohled. */
export const progress = (owned: number, total: number) =>
  h("span", { class: owned ? "progress" : "progress progress--none", style: `--done: ${total ? Math.min(1, owned / total) : 0}`, "aria-hidden": "true" });

/** Místo chybějící karty: tmavá díra ve tvaru karty s jejím číslem, případně i jménem. */
export const numberSlot = (value: string | number, name?: string) =>
  h("span", { class: "slot" }, num(value), name ? h("span", { class: "slot__name" }, name) : null);

export interface CardTileOptions {
  /** Kolik kusů hráč má; 0 = chybí a nakreslí se díra. */
  count: number;
  variant?: Variant;
  /** Právě získaná karta: číslo ve výrazné barvě a slovo „nová“. */
  fresh?: boolean;
  /** Cena, nebo prvek, do kterého ji obrazovka doplní, až se načte. */
  price?: string | Node;
  /** Vzácná karta přes dvě pole mřížky .card-grid. */
  large?: boolean;
  href?: string;
  onclick?: (e: Event) => void;
}

/** Dlaždice karty do mřížky `.card-grid`: obrázek nebo díra, pod ním číslo, vzácnost, kusy a cena. */
export function cardTile(card: Card, opts: CardTileOptions): HTMLElement {
  const { count, variant = "normal", fresh = false, large = false } = opts;
  const number = cardNumber(card);
  const owned = count > 0;
  const tilted = variant !== "normal" ? VARIANT_LABEL[variant] : null;
  const label = [number, card.name, card.rarity, tilted, owned ? t.kit.copies(count) : t.kit.missing, fresh && t.kit.fresh].filter(Boolean).join(", ");
  const price = h("b", { class: "tile__price" }, opts.price);
  return h(
    opts.href ? "a" : "button",
    {
      class: `tile${owned ? "" : " tile--missing"}${fresh ? " tile--new" : ""}${large && owned ? " tile--large" : ""}`,
      href: opts.href,
      type: opts.href ? undefined : "button",
      onclick: opts.onclick,
      "aria-label": label,
    },
    owned ? cardEl(card, variant, { large }) : numberSlot(number, card.name),
    owned
      ? h("span", { class: "tile__row" }, num(number), rarityMark(card.rarity))
      : h("span", { class: "tile__row" }, rarityMark(card.rarity, false), price),
    owned ? h("span", { class: "tile__sub" }, h("span", null, large ? card.name : t.kit.copies(count)), price) : null,
    !owned && tilted ? h("span", { class: "tile__sub" }, tilted) : null,
    owned && (fresh || tilted || large)
      ? h("span", { class: "tile__sub" }, h("span", null, [fresh && t.kit.fresh, tilted, large && t.kit.copies(count)].filter(Boolean).join(", ")))
      : null,
  );
}

/** Má karta v mřížce dostat velké místo? */
export const isLarge = (card: Card) => rarityInfo(card.rarity).hit;

/** Skóre sady: velké číslo toho, co mám, a z kolika. */
export const score = (owned: number, total: number) =>
  h("span", { class: "score" }, h("span", { class: "num" }, owned), " ", h("span", { class: "score__of" }, t.kit.of(total)));

/** Dvojice cen (Cardmarket v eurech, TCGplayer v dolarech). Hodnoty doplní `show`, nic přitom neposkočí. */
export function pricePair() {
  const eur = h("dd", { class: "t-fig" }, "…");
  const usd = h("dd", { class: "t-fig" }, "…");
  const el = h("dl", { class: "price-pair" }, h("div", null, h("dt", null, "Cardmarket"), eur), h("div", null, h("dt", null, "TCGplayer"), usd));
  const show = (total: PriceTotal) => {
    eur.textContent = total.eur === undefined ? "–" : formatEur(total.eur);
    usd.textContent = total.usd === undefined ? "–" : formatUsd(total.usd);
  };
  return { el, show };
}
