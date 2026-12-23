// Ovládání: přepínač, spojená tlačítka, filtry, lišta hlavní akce.
import { t } from "../../i18n";
import { h } from "../dom";
import { icon } from "../icons";
import { openModal } from "../modal";
import { rarityMark } from "./rarity";

type Child = Parameters<typeof h>[2];

export interface Option<T extends string> {
  value: T;
  label: string;
  /** Rarita, jejíž značka se nakreslí před popisek. */
  mark?: string;
}

/** Přepínač dvou až čtyř voleb, vybraná je vždy právě jedna. */
export function segment<T extends string>(label: string, options: Option<T>[], value: T, onchange: (value: T) => void): HTMLElement {
  const buttons = options.map((o) =>
    h("button", { type: "button", "aria-pressed": String(o.value === value), onclick: () => pick(o.value) }, o.mark ? rarityMark(o.mark) : null, o.label),
  );
  const pick = (next: T) => {
    if (next === value) return;
    value = next;
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(options[i].value === next)));
    onchange(next);
  };
  return h("div", { class: "segment", role: "group", "aria-label": label }, ...buttons);
}

/** Několik spřízněných akcí v jednom pruhu (vzít 1, 10, box). */
export const buttonGroup = (label: string, ...buttons: Child[]) => h("div", { class: "btn-group", role: "group", "aria-label": label }, ...buttons);

export interface FilterGroup {
  label: string;
  options: Option<string>[];
  value: string;
  onchange: (value: string) => void;
}

export interface FilterOptions {
  /** Skupiny se čtou při každém otevření, ať ukazují aktuální volby. */
  groups: () => FilterGroup[];
  /** Kolik filtrů je zapnutých (0 = žádný). */
  active: () => number;
  /** Text tlačítka, které okno zavře, např. „Ukázat 42 karet“. */
  result: () => string;
  reset: () => void;
}

/** Tlačítko Filtry s počtem zapnutých; otevře okno se všemi volbami najednou. */
export function filterButton(opts: FilterOptions) {
  const label = h("span");
  const el = h("button", { class: "btn", type: "button", "aria-haspopup": "dialog", onclick: () => open() }, icon("more"), label);
  const update = () => {
    const n = opts.active();
    label.textContent = n ? t.kit.filtersOn(n) : t.kit.filters;
  };
  const open = () => {
    const body = h("div", { class: "filters__groups" });
    const done = h("button", { class: "btn btn--primary", type: "button", onclick: () => close() });
    const reset = h("button", { class: "btn", type: "button", onclick: () => (opts.reset(), draw()) }, t.kit.clearFilters);
    const refresh = () => {
      done.textContent = opts.result();
      reset.disabled = opts.active() === 0;
      update();
    };
    const group = (g: FilterGroup) => {
      const choices = g.options.map((o) =>
        h(
          "button",
          {
            class: "choice",
            type: "button",
            "aria-pressed": String(o.value === g.value),
            onclick: () => {
              g.onchange(o.value);
              choices.forEach((c, i) => c.setAttribute("aria-pressed", String(g.options[i].value === o.value)));
              refresh();
            },
          },
          o.mark ? rarityMark(o.mark) : null,
          o.label,
        ),
      );
      return h("section", { role: "group", "aria-label": g.label }, h("h3", null, g.label), h("div", { class: "filters__choices" }, ...choices));
    };
    const draw = () => {
      body.replaceChildren(...opts.groups().map(group));
      refresh();
    };
    draw();
    const close = openModal(h("div", { class: "filters" }, h("h2", null, t.kit.filters), body, h("div", { class: "filters__actions" }, reset, done)));
  };
  update();
  return { el, update };
}

/** Hlavní akce obrazovky přilepená k dolní liště. Dej ji jako poslední prvek obrazovky. */
export const actionBar = (...children: Child[]) => h("div", { class: "action-bar" }, ...children);
