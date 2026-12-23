// Regál v obchodě: 10 balíčků sady s předem určeným obsahem, hráč si jeden vybere.
import { loadCards, loadPools, loadSets } from "../data";
import { t } from "../i18n";
import { packProfile } from "../odds";
import { fromSealed, hintLevel, openPack, toSealed } from "../pack";
import { getState, pickFromShelf, type SealedPack, setShelf } from "../store";
import type { Card, SetInfo } from "../types";
import { clear, h, toast } from "../ui/dom";
import { icon } from "../ui/icons";
import { PACK_RATIO, packRatio, packThumb } from "../ui/pack";
import { createPackModel, type PackModel, preparePack } from "../ui/packModel";
import { backLink } from "../ui/parts";
import { sfxPick, unlockAudio } from "../ui/sfx";
import { setFacts, showOdds } from "./shop";

const SHELF_SIZE = 10;

export async function renderPick(root: HTMLElement, setId?: string) {
  const sets = await loadSets();
  const set = sets.find((s) => s.id === setId);
  if (!set) {
    root.append(h("p", { class: "empty" }, t.common.unknownSet));
    return;
  }
  // Fotka obalu pro 3D model (tady i při otevírání) se připraví dopředu.
  preparePack(set.id);
  const [cards, pools] = await Promise.all([loadCards(set.id), loadPools(set.id)]);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const roll = (): SealedPack => toSealed(openPack(packProfile(set.id), pools));

  // Regál zůstává stejný i po obnovení stránky; neplatné balíčky (např. po
  // aktualizaci dat) se nahradí novými.
  let shelf = (getState().shelf[set.id] ?? []).filter((p) => fromSealed(p, byId));
  if (shelf.length !== SHELF_SIZE) {
    shelf = [...shelf, ...Array.from({ length: SHELF_SIZE }, roll)].slice(0, SHELF_SIZE);
    setShelf(set.id, shelf);
  }

  const grid = h("div", { class: "shelf" });
  const actions = h("div", { class: "action-bar shelf__actions" });
  const owned = h("a", { class: "chip", href: `#/open/${set.id}` });
  let selected: number | null = null;

  const refreshOwned = () => {
    const n = getState().packs[set.id] ?? 0;
    owned.textContent = t.common.unopened(n);
    owned.classList.toggle("hidden", n === 0);
  };

  // Sloty se vytvoří jednou; výběr jen přepíná třídu, aby se animace nerestartovaly.
  const slots = (getState().shelf[set.id] ?? []).map((pack, i) => slot(set, pack, byId, i, () => select(i)));
  grid.append(...slots);

  // Vybraný balíček se ukáže jako skutečný 3D model (WebGL), stejný jako při otevírání;
  // jeden model pro celý regál, při výběru jiného balíčku se jen přesune a resetuje.
  // Ostatní balíčky jsou lehké náhledy. Bez WebGL zůstane náhled.
  let model: PackModel | null | undefined;
  let shown: number | null = null;
  const showModel = (i: number | null) => {
    shown = i;
    slots.forEach((el) => el.classList.remove("has-model"));
    if (i === null) {
      model?.el.remove();
      return;
    }
    const pack = getState().shelf[set.id]?.[i];
    const hint = pack ? hintLevel(fromSealed(pack, byId) ?? []) : 0;
    // Klepnutí jde na tlačítko slotu (model dotyky nebere), roztržení se tu nespouští.
    if (model?.usable()) model.reset({ hint, onTear: () => undefined });
    else if (model !== null) model = createPackModel(set, { hint, onTear: () => undefined, alive: () => root.isConnected });
    if (!model) return;
    // Obal 3D modelu stejně vysoký jako náhled: model zabírá 84 % výšky svého obdélníku
    // (poměr 0,62), náhled je vysoký jako balíček s poměrem PACK_RATIO (širší je nižší).
    const thumbRatio = Math.max(packRatio(set.id), PACK_RATIO);
    model.el.style.setProperty("--model-w", `${(0.62 / (0.84 * thumbRatio)) * 100}%`);
    // náhled zůstane, dokud není model hotový: výměna pak není vidět
    const el = model.el;
    el.style.visibility = "hidden";
    slots[i].append(el);
    void model.ready.then(() => {
      if (shown !== i) return;
      el.style.visibility = "";
      slots[i].classList.add("has-model");
    });
  };

  const select = (i: number | null) => {
    selected = i !== null && selected !== i ? i : null;
    slots.forEach((el, j) => {
      el.classList.toggle("is-selected", j === selected);
      el.setAttribute("aria-pressed", String(j === selected));
    });
    if (selected !== null) {
      unlockAudio();
      sfxPick();
    }
    showModel(selected);
    renderActions();
  };

  const take = (open: boolean) => {
    if (selected === null) return;
    const index = selected;
    const replacement = roll();
    pickFromShelf(set.id, index, replacement);
    refreshOwned();
    if (open) {
      location.hash = `#/open/${set.id}`;
      return;
    }
    toast(t.pick.taken(set.name));
    // Na uvolněné místo přijde nový balíček.
    const fresh = slot(set, replacement, byId, index, () => select(index));
    fresh.classList.add("shelf__slot--new");
    slots[index].replaceWith(fresh);
    slots[index] = fresh;
    select(null);
  };

  // Tlačítka až s vybraným balíčkem, do té doby lišta radí, co udělat.
  const renderActions = () => {
    clear(actions);
    actions.classList.toggle("is-idle", selected === null);
    if (selected === null) {
      actions.append(h("p", null, t.pick.intro));
      return;
    }
    actions.append(
      h("button", { class: "btn btn--primary", onclick: () => take(true) }, t.pick.takeAndOpen),
      h("button", { class: "btn", onclick: () => take(false) }, t.pick.justTake),
    );
  };

  refreshOwned();
  renderActions();
  root.append(
    h(
      "section",
      { class: "view-head" },
      h(
        "div",
        { class: "view-head--row" },
        backLink("#/shop", t.pick.back),
        h("button", { class: "btn btn--ghost shelf__odds", onclick: () => showOdds(set) }, icon("info"), t.shop.odds),
      ),
      h("div", { class: "view-head--row" }, h("h1", null, set.name), owned),
      h("p", { class: "muted" }, setFacts(set)),
    ),
    grid,
    actions,
  );
}

function slot(
  set: SetInfo,
  pack: SealedPack,
  byId: Map<string, Card>,
  index: number,
  onSelect: () => void,
): HTMLElement {
  const cards = fromSealed(pack, byId) ?? [];
  // Každý balíček se pohupuje jinak, aby regál nepůsobil strojově.
  const el = h(
    "div",
    { class: "shelf__sway", style: `--sway-delay: ${-((index * 1.7) % 5)}s` },
    packThumb(set, { hint: hintLevel(cards) }),
  );
  return h(
    "button",
    {
      class: "shelf__slot",
      "aria-pressed": "false",
      "aria-label": t.pick.slot(index + 1),
      onclick: onSelect,
    },
    el,
  );
}
