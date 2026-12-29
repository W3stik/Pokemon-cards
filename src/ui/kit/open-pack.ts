// Otevření balíčku. Hlavní ovládání je samotný obal: `packPocket` pod něj dá kapsu s popiskem
// a klepnout jde kamkoli na něj. Kde obal není po ruce (nabídka, spodní lišty), je `openButton`.
import { h } from "../dom";

type Content = Node | null | undefined;

export interface PackPocketOptions {
  /** Obal (`packThumb`), případně celá hromádka. */
  pack: Content[];
  /** Nápis na kapse; bez něj leží obal volně a čtečka ho přeskočí. */
  label: string;
  onopen: () => void;
  /** Popis pod kapsou, patří do stejné klepací plochy. */
  caption?: Content;
}

/** Obal a pod ním kapsa. Pod prstem povyjede a zůstane venku, než se vymění obrazovka. */
export function packPocket(opts: PackPocketOptions) {
  const lip = h("span", { class: "pocket__lip" });
  const el = h(
    "button",
    {
      class: "pocket",
      type: "button",
      onclick: () => {
        if (!lip.hidden) {
          el.classList.add("is-out");
          // když akce obrazovku nevymění, obal se vrátí
          setTimeout(() => el.classList.remove("is-out"), 700);
        }
        opts.onopen();
      },
    },
    h("span", { class: "pocket__pack" }, ...opts.pack),
    lip,
    opts.caption,
  );
  const update = (label: string) => {
    lip.textContent = label;
    lip.hidden = !label;
    el.tabIndex = label ? 0 : -1;
    if (label) el.removeAttribute("aria-hidden");
    else el.setAttribute("aria-hidden", "true");
  };
  update(opts.label);
  return { el, update };
}

export interface OpenButtonOptions {
  label: string;
  /** Kolik balíčků zbývá (text vpravo). */
  note?: string;
  onopen: () => void;
}

/** Velké hlavní tlačítko, které otevírá balíček. */
export function openButton(opts: OpenButtonOptions) {
  const label = h("span", { class: "btn__label" });
  const note = h("span", { class: "btn__note" });
  const el = h("button", { class: "btn btn--primary btn--open", type: "button", onclick: opts.onopen }, label, note);
  const update = (text: string, count = "") => {
    label.textContent = text;
    note.textContent = count;
    note.hidden = !count;
  };
  update(opts.label, opts.note);
  return { el, update };
}
