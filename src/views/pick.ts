// Regál v obchodě: 10 balíčků sady s předem určeným obsahem, hráč si jeden vybere.
import { loadCards, loadPools, loadSets } from "../data";
import { t } from "../i18n";
import { packProfile } from "../odds";
import { fromSealed, hintLevel, openPack, toSealed } from "../pack";
import { getState, pickFromShelf, type SealedPack, setShelf } from "../store";
import type { Card, SetInfo } from "../types";
import { h, toast } from "../ui/dom";
import { openButton } from "../ui/kit";
import { GLINT_AT, omen, omenMs, type Omen } from "../ui/omen";
import { PACK_RATIO, packRatio, packThumb } from "../ui/pack";
import { createPackModel, type PackModel, preparePack } from "../ui/packModel";
import { backLink } from "../ui/parts";
import { sfxPick, unlockAudio } from "../ui/sfx";
import { setFacts, showOdds } from "./shop";

const SHELF_SIZE = 10;
/** Nejmenší odstup dvou znamení (ms), ať se balíčky neozývají naráz. */
const OMEN_GAP = 1100;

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
  const owned = h("a", { class: "link", href: `#/open/${set.id}` });
  let selected: number | null = null;

  const refreshOwned = () => {
    const n = getState().packs[set.id] ?? 0;
    owned.textContent = t.kit.atHome(n);
    owned.classList.toggle("hidden", n === 0);
  };

  // Sloty se vytvoří jednou; výběr jen přepíná třídu, aby se animace nerestartovaly.
  const omens: Omen[] = [];
  const slots = (getState().shelf[set.id] ?? []).map((pack, i) => {
    const { el, sign } = slot(set, pack, byId, i, () => select(i));
    omens[i] = sign;
    return el;
  });
  grid.append(...slots);

  // Balíček se vzácnou kartou se občas ozve (ui/omen.ts), a hned po vybrání taky.
  let lastOmen = 0;
  const react = (i: number) => {
    const sign = omens[i];
    const { level } = sign;
    if (!level) return;
    // balíček vybraný uprostřed znamení ho nejdřív dokončí
    if (sign.busy()) {
      setTimeout(() => root.isConnected && omens[i] === sign && !sign.busy() && react(i), sign.busy() + 60);
      return;
    }
    lastOmen = performance.now();
    sign.react();
    if (shown === i) model?.glint(level, omenMs(level) * GLINT_AT[level], omenMs(level) * 0.6);
  };
  const watch = (i: number, wait: number) => {
    const sign = omens[i];
    if (!sign.level) return;
    setTimeout(() => {
      // jiná obrazovka, nebo je na místě už nový balíček
      if (!root.isConnected || omens[i] !== sign) return;
      if (performance.now() - lastOmen < OMEN_GAP) return watch(i, OMEN_GAP);
      if (!document.hidden) react(i);
      watch(i, sign.pause());
    }, wait);
  };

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
    // Klepnutí jde na tlačítko slotu (model dotyky nebere), roztržení se tu nespouští.
    if (model?.usable()) model.reset({ onTear: () => undefined });
    else if (model !== null) model = createPackModel(set, { onTear: () => undefined, alive: () => root.isConnected });
    if (!model) return react(i);
    // Obal 3D modelu stejně vysoký jako náhled: model zabírá 84 % výšky svého obdélníku
    // (poměr 0,62), náhled je vysoký jako balíček s poměrem PACK_RATIO (širší je nižší).
    const thumbRatio = Math.max(packRatio(set.id), PACK_RATIO);
    model.el.style.setProperty("--model-w", `${(0.62 / (0.84 * thumbRatio)) * 100}%`);
    // náhled zůstane, dokud není model hotový: výměna pak není vidět
    const el = model.el;
    el.style.visibility = "hidden";
    omens[i].el.append(el);
    void model.ready.then(() => {
      if (shown !== i) return;
      el.style.visibility = "";
      slots[i].classList.add("has-model");
      react(i);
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
    fresh.el.classList.add("shelf__slot--new");
    select(null);
    slots[index].replaceWith(fresh.el);
    slots[index] = fresh.el;
    omens[index] = fresh.sign;
    watch(index, fresh.sign.pause());
  };

  // Tlačítko až s vybraným balíčkem, do té doby lišta radí, co udělat.
  const open = openButton({ label: t.pick.takeAndOpen, onopen: () => take(true) }).el;
  const justTake = h("button", { class: "btn", onclick: () => take(false) }, t.pick.justTake);
  const renderActions = () => {
    actions.replaceChildren(...(selected === null ? [h("p", null, t.pick.intro)] : [open, justTake]));
  };

  refreshOwned();
  renderActions();
  omens.forEach((sign, i) => watch(i, 900 + Math.random() * sign.pause() * 0.6));
  root.append(
    h(
      "section",
      { class: "shelf-head" },
      backLink("#/shop", t.pick.back),
      h("button", { class: "link", type: "button", onclick: () => showOdds(set) }, t.shop.odds),
      h("div", { class: "shelf-head__title" }, h("h1", null, set.name), owned),
      h("p", { class: "t-note" }, setFacts(set)),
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
): { el: HTMLElement; sign: Omen } {
  const cards = fromSealed(pack, byId) ?? [];
  // Každý balíček se pohupuje jinak, aby regál nepůsobil strojově.
  const thumb = packThumb(set);
  const sway = h("div", { class: "shelf__sway", style: `--sway-delay: ${-((index * 1.7) % 5)}s` }, thumb);
  const sign = omen(hintLevel(cards), thumb, sway);
  const el = h(
    "button",
    {
      class: "shelf__slot",
      "aria-pressed": "false",
      "aria-label": t.pick.slot(index + 1),
      onclick: onSelect,
    },
    sign.el,
  );
  return { el, sign };
}
