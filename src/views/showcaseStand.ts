// Stojan ve vitríně: jedna karta na pozadí, které si hráč vybere. Karta stojí na poličce se jmenovkou.
import { cardNumber } from "../data";
import { t } from "../i18n";
import type { ShowcaseItem } from "../showcase";
import { type Backdrop, removeStand, setBackdrop } from "../store";
import { h } from "../ui/dom";
import { icon } from "../ui/icons";
import { num, rarityMark, segment } from "../ui/kit";
import { packArtUrl } from "../ui/pack";
import { setStyle } from "../ui/theme";

const numberOf = (item: ShowcaseItem) => (item.card ? cardNumber(item.card) : (item.real?.number ?? ""));
const artOf = (item: ShowcaseItem) => item.card?.imgLarge ?? `${item.real?.image}/high.webp`;
const packOf = (item: ShowcaseItem) => (item.set ? packArtUrl(item.set.id, true) : null);

/** Co je za kartou. Obrázky jsou ztlumené barvou sady, ať vyniká karta. */
function scenery(item: ShowcaseItem, backdrop: Backdrop): HTMLElement | null {
  const picture = (src: string) => h("img", { class: `stand__pic stand__pic--${backdrop}`, alt: "", decoding: "async", draggable: "false", src });
  if (backdrop === "number") return num(numberOf(item));
  if (backdrop === "art") return picture(artOf(item));
  const pack = backdrop === "pack" && packOf(item);
  return pack ? picture(pack) : null;
}

export interface StandOptions {
  item: ShowcaseItem | null;
  backdrop: Backdrop;
  editing: boolean;
  /** Hotová karta (mezi překresleními stejný prvek, ať neproblikne). */
  face: HTMLElement | null;
  label: string;
  /** Klepnutí na vystavenou kartu. */
  onopen: () => void;
  /** Výběr karty na stojan. */
  onchoose: () => void;
}

export function standView({ item, backdrop, editing, face, label, onopen, onchoose }: StandOptions): HTMLElement {
  const card = h(
    "button",
    { class: "stand__card", type: "button", "aria-label": `${t.showcase.stand}: ${item ? label : t.showcase.empty}`, onclick: item && !editing ? onopen : onchoose },
    face ?? h("span", { class: "slot vitrine__empty" }, icon("plus"), h("span", { class: "slot__name" }, t.showcase.add)),
  );
  // karta ze sady, která ve hře není, obal nemá
  const kinds = (["number", "color", "art", "pack"] as Backdrop[]).filter((kind) => kind !== "pack" || (item && packOf(item)));
  return h(
    "section",
    { class: `stand${item?.set ? " themed" : ""}`, style: item?.set ? setStyle(item.set.id) : "", "aria-label": t.showcase.stand },
    h("div", { class: "stand__scene", dataset: { backdrop } }, h("div", { class: "stand__back", "aria-hidden": "true" }, item && scenery(item, backdrop)), card),
    h(
      "div",
      { class: "stand__plate" },
      item
        ? h("div", null, h("h2", { class: "t-head" }, item.name), h("p", { class: "t-note" }, [item.setName, item.from === "real" && t.showcase.realCard].filter(Boolean).join(", ")))
        : h("p", { class: "t-note" }, t.showcase.standHint),
      item ? h("p", { class: "stand__number" }, item.card ? rarityMark(item.card.rarity) : null, num(numberOf(item))) : null,
    ),
    editing && item
      ? h(
          "div",
          { class: "stand__tools" },
          segment(t.showcase.backdrop, kinds.map((value) => ({ value, label: t.showcase.backdrops[value] })), kinds.includes(backdrop) ? backdrop : "number", setBackdrop),
          h("button", { class: "btn", type: "button", onclick: onchoose }, t.showcase.standReplace),
          h("button", { class: "btn", type: "button", onclick: removeStand }, t.showcase.standRemove),
        )
      : null,
  );
}
