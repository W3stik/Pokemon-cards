// Řada velkých balíčků, kterou se listuje prstem: uprostřed vybraná sada, po stranách vykukují sousední.
// Posouvání a zastavení na balíčku dělá prohlížeč (scroll snap), tady se jen pozná, který je uprostřed.
import type { SetInfo } from "../types";
import { h } from "./dom";
import { packThumb } from "./pack";

/** Kolik balíčků na každou stranu má obal nejmíň (na širokém displeji všechny viditelné); další se doplní při listování, ať start nestahuje fotky všech sad. */
const NEAR = 2;
/** Prohlížeč bez události `scrollend`: po takové době klidu se posun bere jako dokončený. */
const SETTLE_MS = 140;

/**
 * `onpick` se zavolá, až se řada zastaví na jiné sadě. Klepnutí na balíček uprostřed otevře `href(set)`,
 * na sousední k němu dolistuje. Pro klávesnici a čtečku je na stránce seznam sad, řada je pro ně navíc.
 */
export function packRow(sets: SetInfo[], start: SetInfo, { href, onpick }: { href: (set: SetInfo) => string; onpick: (set: SetInfo) => void }) {
  let at = Math.max(0, sets.indexOf(start));
  let picked = at;
  const items = sets.map((set, i) =>
    h("a", {
      class: "pack-row__item",
      href: href(set),
      tabindex: "-1",
      draggable: "false",
      onclick: (e: Event) => {
        if (i === at) return;
        e.preventDefault();
        scrollTo(i, "smooth");
      },
    }),
  );
  const el = h("div", { class: "pack-row", tabindex: "-1", "aria-hidden": "true" }, ...items);

  const step = () => (items.length > 1 ? items[1].offsetLeft - items[0].offsetLeft : 0);
  const mark = () => {
    const near = Math.max(NEAR, Math.ceil(el.clientWidth / 2 / (step() || Infinity)));
    items.forEach((item, i) => {
      item.classList.toggle("is-current", i === at);
      if (Math.abs(i - at) <= near && !item.firstChild) item.append(packThumb(sets[i]));
    });
  };
  const scrollTo = (i: number, behavior: ScrollBehavior) => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * step(), behavior: calm ? "instant" : behavior });
  };
  const settle = () => {
    if (at === picked) return;
    picked = at;
    onpick(sets[at]);
  };

  let timer = 0;
  const waits = !("onscrollend" in window);
  el.addEventListener(
    "scroll",
    () => {
      const width = step();
      if (!width) return;
      const next = Math.min(items.length - 1, Math.max(0, Math.round(el.scrollLeft / width)));
      if (next !== at) {
        at = next;
        mark();
      }
      if (!waits) return;
      clearTimeout(timer);
      timer = window.setTimeout(settle, SETTLE_MS);
    },
    { passive: true },
  );
  if (!waits) el.addEventListener("scrollend", settle);
  // šířka je známá až na stránce a mění se otočením telefonu; vybraný balíček zůstane uprostřed
  new ResizeObserver(() => {
    scrollTo(picked, "instant");
    mark();
  }).observe(el);
  mark();

  /** Vybere sadu zvenku (seznam na počítači) a dolistuje k ní; `onpick` se už nevolá. */
  const show = (set: SetInfo) => {
    const i = sets.indexOf(set);
    if (i < 0) return;
    picked = i;
    // přes půl seznamu by se jinak listovalo dlouho a cestou stahovaly všechny obaly
    if (Math.abs(i - at) > NEAR) scrollTo(i, "instant");
    else scrollTo(i, "smooth");
  };
  return { el, show };
}
