// Pohyb cen nad mřížkou: rozdíl celé sbírky proti průměru za 30 dní a tři karty, které se
// pohnuly nejvíc. Jen čísla; žádné rady, co s kartami dělat.
import { locale, t } from "../../i18n";
import { priceMovement } from "../../scan/priceMove";
import type { RealCard } from "../../scan/realSets";
import { h } from "../../ui/dom";
import { shortEur, signedEur, signedPercent } from "./format";
import type { PriceProgress } from "./loader";
import { realArt } from "./tile";

const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric", year: "numeric" });
const TOP = 3;

export function movementBlock(onopen: (id: string) => void, onretry: () => void) {
  const head = h("p", { class: "movement__total t-name" });
  const note = h("p", { class: "t-note" });
  const retry = h("button", { class: "link", type: "button", hidden: true, onclick: onretry }, t.app.retry);
  const movers = h("ul", { class: "movement__cards", "aria-label": t.priceMove.movers });
  const el = h("section", { class: "movement", "aria-label": t.priceMove.title }, head, movers, note, retry);
  // místo pro karty je připravené, než se ceny načtou, takže mřížka pod ním neposkočí
  const holes = () => Array.from({ length: TOP }, () => h("li", { class: "mover", "aria-hidden": "true" }, h("span", { class: "slot" })));
  let shown = "";

  const show = (cards: RealCard[], progress: PriceProgress) => {
    const loading = progress.done < progress.total;
    const move = loading ? null : priceMovement(cards, TOP);
    const problem = !navigator.onLine && progress.oldest !== undefined ? t.priceMove.offlineSince(day.format(progress.oldest)) : t.priceMove.failed(progress.failed);
    const failed = !loading && progress.failed > 0;

    head.textContent = loading ? t.priceMove.loading : move ? t.priceMove.total(signedEur(move.diff)) : failed ? (navigator.onLine ? t.priceMove.failedAll : t.priceMove.offline) : t.priceMove.none;
    head.classList.toggle("is-up", !!move && move.diff > 0);
    note.textContent = loading
      ? t.realSets.progress(progress.done, progress.total)
      : [move ? t.priceMove.coverage(move.counted, move.pieces) : failed ? "" : t.priceMove.noneWhy, failed && move ? problem : ""].filter(Boolean).join(" ");
    note.hidden = !note.textContent;
    retry.hidden = !failed;

    const list = move?.movers ?? [];
    const key = loading ? "loading" : list.map((m) => `${m.card.id}|${m.variant}|${m.diff}`).join(" ");
    movers.hidden = !loading && list.length === 0;
    if (key === shown) return;
    shown = key;
    movers.replaceChildren(
      ...(loading
        ? holes()
        : list.map((m) => {
            const name = m.card.card?.name ?? m.card.id;
            const percent = signedPercent(m.ratio);
            return h(
              "li",
              null,
              h(
                "button",
                {
                  class: `mover${m.diff > 0 ? " is-up" : ""}`,
                  type: "button",
                  "aria-label": [name, m.card.card?.setName, t.priceMove.total(signedEur(m.diff)), percent].filter(Boolean).join(", "),
                  onclick: () => onopen(m.card.id),
                },
                m.card.card ? realArt(m.card.card, m.variant) : h("span", { class: "slot" }),
                h("span", { class: "mover__diff" }, h("b", null, shortEur(m.diff)), h("span", null, percent)),
                h("span", { class: "mover__name" }, name),
              ),
            );
          })),
    );
  };
  return { el, show };
}
