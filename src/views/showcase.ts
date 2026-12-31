// Vitrína (#/showcase): nahoře stojan s jednou kartou (showcaseStand.ts), pod ním jedna stránka alba s devíti kartami, které chce hráč ukazovat. Mohou být
// z balíčků i skutečné. V klidu jsou na ní jen karty; úpravy (výměna, přesun, odebrání) se
// zapínají tlačítkem a jdou prstem, tažením i klávesnicí.
import { cardNumber } from "../data";
import { t } from "../i18n";
import { rarityInfo, VARIANT_LABEL } from "../odds";
import { loadShowcase, loadStand, showcaseChoices, type ShowcaseItem } from "../showcase";
import { getState, moveShowcase, realCounts, removeShowcase, setShowcase, setStand, SHOWCASE_SLOTS, type ShowcaseSource, subscribe } from "../store";
import { h, toast } from "../ui/dom";
import { icon } from "../ui/icons";
import { cardEl, enableFoil, enableTilt } from "../ui/holo";
import { num, segment } from "../ui/kit";
import { openModal } from "../ui/modal";
import { emptyState, titleRow } from "../ui/parts";
import { setTheme } from "../ui/theme";
import { openCardModal } from "./cardModal";
import { standView } from "./showcaseStand";

/** Volné místo; první z nich i řekne, že se na něj vybírá karta. */
const emptySlot = (first: boolean) => h("span", { class: "slot vitrine__empty" }, icon("plus"), first ? h("span", { class: "slot__name" }, t.showcase.add) : null);

/** Obrázek skutečné karty se stejnými vrstvami, jaké má karta ze hry (lesk jen u reverse). */
function realCardEl(item: ShowcaseItem, large: boolean): HTMLElement {
  return h(
    "div",
    { class: `pcard shine-${item.variant === "normal" ? "none" : "holo"} variant-${item.variant}` },
    h(
      "div",
      { class: "pcard__inner" },
      h("img", {
        class: "pcard__img",
        src: `${item.real!.image}/${large ? "high" : "low"}.webp`,
        alt: item.name,
        loading: large ? "eager" : "lazy",
        decoding: "async",
        draggable: "false",
      }),
      h("div", { class: "pcard__shine" }),
      h("div", { class: "pcard__glare" }),
    ),
  );
}

export const showcaseImage = (item: ShowcaseItem, large = false): HTMLElement =>
  item.card ? cardEl(item.card, item.variant, { large }) : realCardEl(item, large);

const describe = (item: ShowcaseItem) =>
  [item.name, item.setName, item.card ? cardNumber(item.card) : item.real?.number, item.variant !== "normal" && VARIANT_LABEL[item.variant], item.from === "real" && t.showcase.realCard]
    .filter(Boolean)
    .join(", ");

export async function renderShowcase(root: HTMLElement) {
  const real = document.body.dataset.mode === "real";
  const back = real ? (["#/cards", t.cards.title] as const) : (["#/album", t.album.title] as const);
  const editBtn = h("button", { class: "btn", type: "button", onclick: () => setEditing(!editing) });
  const summary = h("p", { class: "t-note vitrine__summary", role: "status" });
  const page = h("div", { class: "vitrine__page", role: "group", "aria-label": t.showcase.title });
  const tools = h("div", { class: "vitrine__tools" });
  let items: (ShowcaseItem | null)[] = Array(SHOWCASE_SLOTS).fill(null);
  const stand = h("div");
  let onStand: ShowcaseItem | null = null;
  /** Karta na stojanu je zvlášť: stejná může být i na stránce. */
  let standFace: { key: string; el: HTMLElement } | null = null;
  let editing = false;
  /** Vybrané místo při úpravách a jestli se z něj karta právě přesouvá. */
  let selected: number | null = null;
  let moving = false;

  /** Hotové karty: při výběru a přesunu se jen přeloží, nový obrázek by problikl. */
  const faces = new Map<string, HTMLElement>();
  const faceOf = (item: ShowcaseItem) => {
    const key = `${item.from}:${item.id}|${item.variant}`;
    let face = faces.get(key);
    if (!face) {
      face = showcaseImage(item, true);
      enableTilt(face, { enabled: () => !editing });
      faces.set(key, face);
    }
    return face;
  };

  root.classList.add("vitrine");
  root.append(h("div", { class: "vitrine__side" }, titleRow(back[0], back[1], t.showcase.title, editBtn), stand, summary, tools), page);

  const setEditing = (on: boolean) => {
    editing = on;
    selected = null;
    moving = false;
    draw();
  };
  const move = (from: number, to: number) => {
    selected = null;
    moving = false;
    if (from === to) return draw();
    moveShowcase(from, to); // obrazovku překreslí odběr změn
    page.querySelectorAll<HTMLElement>("button")[to]?.focus();
  };
  const choose = (slot: number) =>
    openPicker((item) => {
      selected = null;
      if (!setShowcase(slot, item)) toast(t.showcase.notOwned);
    });

  const drawStand = () => {
    const key = onStand && `${onStand.from}:${onStand.id}|${onStand.variant}`;
    if (!onStand || !key) standFace = null;
    else if (standFace?.key !== key) {
      const el = showcaseImage(onStand, true);
      enableTilt(el);
      if (onStand.card) enableFoil(el, onStand.card, onStand.variant);
      standFace = { key, el };
    }
    const item = onStand;
    const inside = stand.contains(document.activeElement);
    const at = inside ? [...stand.querySelectorAll("button")].indexOf(document.activeElement as HTMLButtonElement) : -1;
    stand.replaceChildren(
      standView({
        item,
        backdrop: getState().stand?.backdrop ?? "number",
        editing,
        face: standFace?.el ?? null,
        label: item ? describe(item) : "",
        onopen: () => item && showItem(item),
        onchoose: () => openPicker((picked) => void (setStand(picked) || toast(t.showcase.notOwned)), false),
      }),
    );
    if (at >= 0) stand.querySelectorAll("button")[at]?.focus({ preventScroll: true });
  };

  const onslot = (i: number) => {
    const item = items[i];
    if (moving && selected !== null) return move(selected, i);
    if (!item) return choose(i);
    if (!editing) return showItem(item);
    selected = selected === i ? null : i;
    draw();
  };

  const draw = () => {
    const focused = [...page.children].indexOf(document.activeElement as Element);
    const filled = items.filter((i) => i !== null);
    // barvu stránce dá karta na stojanu, pak karta uprostřed, jinak první karta ze hry
    setTheme((onStand?.set ?? items[4]?.set ?? filled.find((i) => i.set)?.set)?.id ?? getState().history[0]?.setId);
    summary.textContent = editing
      ? moving
        ? t.showcase.moveHint
        : t.showcase.editHint
      : filled.length
        ? t.showcase.summary(filled.length, filled.filter((i) => i.from === "real").length)
        : t.showcase.intro;
    editBtn.textContent = editing ? t.showcase.done : t.showcase.edit;
    editBtn.classList.toggle("btn--primary", editing);
    editBtn.hidden = filled.length === 0 && !onStand && !editing;
    drawStand();
    page.classList.toggle("is-editing", editing);
    page.classList.toggle("is-moving", moving);
    page.replaceChildren(
      ...items.map((item, i) => {
        const el = h(
          "button",
          {
            class: `vitrine__slot${selected === i ? " is-selected" : ""}`,
            type: "button",
            "aria-label": `${t.showcase.slot(i + 1)}: ${item ? describe(item) : t.showcase.empty}`,
            "aria-pressed": editing && item ? String(selected === i) : undefined,
            onclick: () => onslot(i),
          },
          item ? faceOf(item) : emptySlot(i === items.indexOf(null) && !moving),
        );
        if (item && editing) drag(el, i);
        return el;
      }),
    );
    if (focused >= 0) (page.children[focused] as HTMLElement).focus({ preventScroll: true });

    const at = selected;
    tools.replaceChildren(
      ...(at === null || moving
        ? []
        : [
            h("button", { class: "btn", type: "button", onclick: () => choose(at) }, t.showcase.replace),
            h("button", { class: "btn", type: "button", onclick: () => ((moving = true), draw(), (page.children[at] as HTMLElement).focus()) }, t.showcase.move),
            h("button", { class: "btn", type: "button", onclick: () => ((selected = null), removeShowcase(at)) }, t.showcase.remove),
          ]),
    );
  };

  /** Přetažení karty na jiné místo prstem nebo myší. */
  const drag = (el: HTMLElement, from: number) => {
    let start: { x: number; y: number } | null = null;
    let over = -1;
    let moved = false;
    const end = () => {
      if (!start) return;
      start = null;
      el.classList.remove("is-lifted");
      el.style.translate = "";
      page.querySelectorAll(".is-target").forEach((t) => t.classList.remove("is-target"));
    };
    el.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      start = { x: e.clientX, y: e.clientY };
      moved = false;
      over = -1;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove", (e) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 8) return;
      moved = true;
      el.classList.add("is-lifted");
      el.style.translate = `${dx}px ${dy}px`;
      const slots = [...page.children] as HTMLElement[];
      over = slots.findIndex((s) => {
        if (s === el) return false;
        const r = s.getBoundingClientRect();
        return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      });
      slots.forEach((s, i) => s.classList.toggle("is-target", i === over));
    });
    el.addEventListener("pointerup", () => {
      const to = over;
      end();
      if (moved && to >= 0) move(from, to);
    });
    el.addEventListener("pointercancel", end);
    // po tažení prohlížeč pošle i klepnutí, to kartu vybrat nemá
    el.addEventListener("click", (e) => moved && (e.stopImmediatePropagation(), (moved = false)), { capture: true });
  };

  // Šipky chodí po stránce 3 × 3, Delete při úpravách kartu odebere, Esc výběr zruší.
  page.addEventListener("keydown", (e) => {
    const i = [...page.children].indexOf(document.activeElement as Element);
    if (i < 0) return;
    const col = i % 3;
    const to = { ArrowLeft: col ? i - 1 : i, ArrowRight: col < 2 ? i + 1 : i, ArrowUp: i - 3, ArrowDown: i + 3 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      (page.children[to] as HTMLElement | undefined)?.focus();
    } else if (editing && (e.key === "Delete" || e.key === "Backspace") && items[i]) {
      e.preventDefault();
      selected = null;
      moving = false;
      removeShowcase(i);
    } else if (e.key === "Escape" && selected !== null) {
      selected = null;
      moving = false;
      draw();
    }
  });

  let loading = 0;
  const load = async () => {
    const run = ++loading;
    const [next, single] = await Promise.all([loadShowcase(), loadStand()]);
    if (run !== loading || !root.isConnected) return;
    items = next;
    onStand = single;
    draw();
  };
  const off = subscribe(() => (root.isConnected ? void load().catch(() => undefined) : off()));
  await load();
}

/** Karta z vitríny zblízka: ze hry v detailu, skutečná jako velký obrázek. */
function showItem(item: ShowcaseItem) {
  if (item.card && item.set) return openCardModal(item.card, item.set);
  const count = realCounts(item.id)[item.variant] ?? 0;
  const card = showcaseImage(item, true);
  enableTilt(card);
  openModal(
    h(
      "div",
      { class: "vitrine-real" },
      card,
      h(
        "div",
        null,
        num(item.real?.number ?? ""),
        h("div", null, h("h2", null, item.name), h("p", null, item.setName), h("p", null, `${t.showcase.realCard}, ${t.kit.copies(count)}`)),
      ),
      h("a", { class: "btn", href: "#/cards" }, t.showcase.toRealCards),
    ),
  );
}

const PAGE = 48;

/** Okno s výběrem karty: ze hry (nejvzácnější první), nebo ze skutečných. */
function openPicker(onpick: (item: ShowcaseItem) => void, page = true) {
  let from: ShowcaseSource = document.body.dataset.mode === "real" ? "real" : "game";
  let query = "";
  let shown = PAGE;
  let list: ShowcaseItem[] = [];
  let run = 0;
  const grid = h("div", { class: "picker__grid" });
  const more = h("button", { class: "btn", type: "button", onclick: () => ((shown += PAGE), draw()) }, t.showcase.showMore);
  const input = h("input", { class: "find__input", type: "search", autocomplete: "off", "aria-label": t.album.search, placeholder: t.album.searchPlaceholder });

  const draw = () => {
    const q = query.trim().toLowerCase();
    const found = list.filter((i) => !q || i.name.toLowerCase().includes(q) || i.setName.toLowerCase().includes(q) || (i.card ? cardNumber(i.card) : i.real?.number)?.toLowerCase() === q);
    more.hidden = found.length <= shown;
    if (!found.length) return grid.replaceChildren(emptyState(list.length ? "search" : "cards", list.length ? t.album.noMatch : t.showcase.noCards));
    grid.replaceChildren(
      ...found.slice(0, shown).map((item) =>
        h(
          "button",
          { type: "button", "aria-label": describe(item), onclick: () => (close(), onpick(item)) },
          showcaseImage(item),
          h("span", null, [item.card ? cardNumber(item.card) : item.real?.number, item.name, item.variant !== "normal" && VARIANT_LABEL[item.variant]].filter(Boolean).join(" ")),
        ),
      ),
    );
  };
  const load = async () => {
    const mine = ++run;
    shown = PAGE;
    more.hidden = true;
    grid.replaceChildren(...Array.from({ length: 6 }, () => h("span", { class: "slot", "aria-hidden": "true" })));
    try {
      const next = await showcaseChoices(from, page);
      if (mine !== run) return;
      const rank = (i: ShowcaseItem) => (i.card ? rarityInfo(i.card.rarity).rank : 0);
      list = next.sort((a, b) => rank(b) - rank(a));
      draw();
    } catch {
      if (mine === run) grid.replaceChildren(emptyState("sync", t.app.loadError, h("button", { class: "btn", type: "button", onclick: () => void load() }, t.app.retry)));
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  input.addEventListener("input", () => {
    query = input.value;
    shown = PAGE;
    clearTimeout(timer);
    timer = setTimeout(draw, 160);
  });
  const close = openModal(
    h(
      "div",
      { class: "picker" },
      h("h2", null, t.showcase.add),
      segment(
        t.showcase.add,
        [
          { value: "game", label: t.showcase.fromGame },
          { value: "real", label: t.showcase.fromReal },
        ],
        from,
        (v) => ((from = v), void load()),
      ),
      input,
      grid,
      more,
    ),
    "modal__box--wide",
  );
  void load();
}
