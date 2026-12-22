// Přechod z balíku karet do přehledu: poslední karta přejede z místa, kde ji hráč pustil,
// na svou dlaždici a odhozené karty se k ní sletí ze stran, kam odletěly (u god packu
// z vějíře). Přehled sám o tom neví, jen se jeho karty (`data-key`) rozjedou z jiných míst.
// Nejlepší karta nemá dlaždici v mřížce, ale velké místo nahoře.
import { collectionKey } from "../store";
import type { PulledCard } from "../types";
import { prefersReducedMotion } from "../ui/dom";
import { EASE } from "../ui/motion";
import { undim } from "../ui/reveal";

interface Origin {
  /** Střed karty na obrazovce a její šířka. */
  x: number;
  y: number;
  width: number;
  rot: number;
}

/** Natočení karty z její matice (stupně). */
function angle(el: HTMLElement): number {
  const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  return (Math.atan2(m.b, m.a) * 180) / Math.PI;
}

/**
 * Zapamatuje si, kde karty balíku jsou, než je přehled nahradí. Vrácená funkce (volá se
 * po vykreslení přehledu) z těch míst rozjede dlaždice.
 */
export function gatherPile(stage: HTMLElement, cards: PulledCard[]): () => void {
  undim(stage);
  const pile = stage.querySelector<HTMLElement>(".pile");
  if (!pile) return () => undefined;
  const reduced = prefersReducedMotion();
  const home = pile.getBoundingClientRect();
  const width = home.width;
  const current = pile.querySelector<HTMLElement>(".pile__item.is-current");
  const origins = [...pile.querySelectorAll<HTMLElement>(".pile__item")].map((item): Origin => {
    const side = Number(item.dataset.side ?? 0);
    const gone = side !== 0 && !item.classList.contains("is-fan");
    // odhozená karta čeká za okrajem obrazovky, neodhozená (přeskočení) na balíku
    if (gone) return { x: innerWidth / 2 + side * (innerWidth / 2 + width * 0.6), y: home.top + home.height * 0.45, width: width * 0.8, rot: side * 24 };
    const r = item.getBoundingClientRect();
    const rot = angle(item);
    // ohraničení natočené karty je širší než karta
    const rad = (Math.abs(rot) * Math.PI) / 180;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width / (Math.cos(rad) + Math.sin(rad) * (88 / 63)), rot };
  });
  // Obrázky karet v balíku jsou už dekódované: přesunou se do dlaždic, jinak by dlaždice
  // letěly prázdné, než prohlížeč stejný obrázek znovu připraví.
  const images = [...pile.querySelectorAll<HTMLImageElement>(".pile__item .pcard__img")];
  const lastIndex = current ? [...pile.querySelectorAll(".pile__item")].indexOf(current) : -1;

  return () => {
    const tiles = [...stage.querySelectorAll<HTMLElement>(".summary [data-key]")];
    const tileOf = new Map(tiles.map((tile, j) => [tile.dataset.key, j]));
    // stejné karty mají v přehledu jednu dlaždici: přiletí na ni ta naposledy odhalená
    const source = new Map<number, number>();
    cards.forEach((c, i) => {
      const tile = tileOf.get(collectionKey(c.card.id, c.variant));
      if (tile === undefined) return;
      if (i <= lastIndex || !source.has(tile)) source.set(tile, i);
    });
    const reuseImage = (tile: HTMLElement, i: number) => tile.querySelector(".pcard__img")?.replaceWith(images[i]);
    if (reduced) {
      tiles.forEach((tile, j) => source.has(j) && reuseImage(tile, source.get(j)!));
      stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
      return;
    }
    // nejdřív změřit, pak měnit
    const boxes = tiles.map((tile) => ({ tile: tile.getBoundingClientRect(), card: (tile.querySelector(".pcard") ?? tile).getBoundingClientRect() }));
    tiles.forEach((tile, j) => {
      const i = source.get(j);
      const from = i === undefined ? undefined : origins[i];
      if (!from) return;
      reuseImage(tile, i!);
      const { tile: box, card } = boxes[j];
      const scale = from.width / card.width;
      const ox = card.left - box.left + card.width / 2;
      const oy = card.top - box.top + card.height / 2;
      const isLast = i === lastIndex;
      tile.style.animation = "none";
      tile.style.contentVisibility = "visible";
      tile.style.transformOrigin = `${ox}px ${oy}px`;
      const timing = { duration: isLast ? 560 : 520, delay: isLast ? 0 : 60 + Math.min(j, 12) * 28, easing: EASE.out, fill: "backwards" as const };
      tile
        .animate(
          [
            {
              transform: `translate(${from.x - card.left - card.width / 2}px, ${from.y - card.top - card.height / 2}px) rotate(${from.rot}deg) scale(${scale})`,
              zIndex: isLast ? 30 : 10,
            },
            { transform: "none", zIndex: isLast ? 30 : 10 },
          ],
          timing,
        )
        .finished.then(
          () => {
            tile.style.contentVisibility = "";
            tile.style.transformOrigin = "";
          },
          () => undefined,
        );
      // popisek je u velké karty nečitelně velký: objeví se až na místě
      const labels = tile.matches(".summary__best-card") ? [tile.nextElementSibling] : tile.querySelectorAll(".tile-meta, .tile-flags, .count-badge");
      for (const label of labels) label?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], timing);
    });
    stage.querySelector(".summary__head")?.animate(
      [
        { opacity: 0, transform: "translateY(-8px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 360, delay: 160, easing: EASE.out, fill: "backwards" },
    );
  };
}
