// Trhací pruh: jediné ovládání, které otevírá balíček. Vroubkovaný okraj obalu se odtrhne
// klepnutím, tahem prstu doprava nebo klávesou; na nic jiného se nepoužívá.
import { h, prefersReducedMotion } from "../dom";

export interface TearStripOptions {
  label: string;
  /** Kolik balíčků zbývá (text vpravo). */
  note?: string;
  onopen: () => void;
  /** Nízký pruh do řádku seznamu. */
  small?: boolean;
}

/** V klidu je pruh kousek natržený, aby bylo vidět, že se trhá. */
const REST = 0.13;
/** Za polovinou šířky se odtrhne sám. */
const COMMIT = 0.55;
/** Jak vysoko se odtržený kus zvedne (px). */
const LIFT = 15;

export function tearStrip(opts: TearStripOptions) {
  const label = h("span", { class: "tear__label" });
  const note = h("span", { class: "tear__note" });
  const el = h(
    "button",
    { class: `tear${opts.small ? " tear--small" : ""}`, type: "button" },
    h("span", { class: "tear__crimp" }),
    h("span", { class: "tear__crimp tear__crimp--torn" }),
    h("span", { class: "tear__body" }, label, note),
  );
  const update = (text: string, count = "") => {
    label.textContent = text;
    note.textContent = count;
  };
  update(opts.label, opts.note);

  const set = (torn: number) => {
    const width = el.clientWidth || 360;
    el.style.setProperty("--torn", torn.toFixed(3));
    el.style.setProperty("--curl", `${((Math.atan(LIFT / (torn * width)) * 180) / Math.PI).toFixed(2)}deg`);
  };
  let start = 0;
  let moved = 0;
  let busy = false;
  // sklon odtrženého kousku závisí na šířce, ta je známá až po vložení do stránky
  new ResizeObserver(() => !busy && set(REST)).observe(el);

  const open = () => {
    if (busy) return;
    if (prefersReducedMotion()) return opts.onopen();
    busy = true;
    set(1);
    el.classList.add("tear--open");
    setTimeout(() => {
      opts.onopen();
      // když akce obrazovku nevymění, pruh se vrátí
      setTimeout(() => {
        busy = false;
        el.classList.remove("tear--open");
        set(REST);
      }, 400);
    }, 280);
  };
  el.addEventListener("pointerdown", (e) => {
    if (busy || e.button) return;
    start = e.clientX;
    moved = 0;
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", (e) => {
    if (busy || !el.hasPointerCapture(e.pointerId)) return;
    moved = e.clientX - start;
    if (moved > 4) set(Math.min(1, REST + moved / el.clientWidth));
  });
  el.addEventListener("pointercancel", () => !busy && set(REST));
  // klepnutí i klávesa pruh odtrhnou; nedotažený tah se vrátí
  el.addEventListener("click", (e) => {
    const dragged = e.detail > 0 && Math.abs(moved) > 8;
    if (dragged && REST + moved / el.clientWidth < COMMIT) return set(REST);
    open();
  });
  return { el, update };
}
