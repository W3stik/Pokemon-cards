// Otevírání balíčků: výběr sady, 3D balíček a jeho roztržení, pak balík karet
// (openPile.ts) a přehled (openSummary.ts). Přehrávání god packu ze Síně slávy.
import { loadCards, loadPools, loadSets, setIdOfCard } from "../data";
import { drawLooseEnergy } from "../energy";
import { t } from "../i18n";
import { packProfile, rarityInfo } from "../odds";
import { energyFirst, fromSealed, hintLevel, isGodPack, openPack } from "../pack";
import { type CardPrice, loadSetPrices } from "../prices";
import { getState, nextSealed, recordOpening, recordOpenings } from "../store";
import type { Card, PulledCard, SetInfo } from "../types";
import { animationEnd, append, clear, h, prefersReducedMotion, sleep } from "../ui/dom";
import { CARD_BACK_URL, preload } from "../ui/holo";
import { groupBySeries } from "../ui/eras";
import { num, packPocket } from "../ui/kit";
import { packArtUrl, packRatio, packThumb, prefetchPackArt } from "../ui/pack";
import { createPackLight, type PackLight } from "../ui/packLight";
import { createPackModel, type PackModel, preparePack } from "../ui/packModel";
import { emptyState } from "../ui/parts";
import { sfxCharge, sfxGodPack, sfxHit, sfxRip, sfxTear, unlockAudio } from "../ui/sfx";
import { setStyle, setTheme } from "../ui/theme";
import { cssPack } from "./openCssPack";
import { gatherPile, type Origins } from "./openFinale";
import { showPile } from "./openPile";
import { showSummary, warmSummary } from "./openSummary";

/** Nejdéle takhle dlouho čekají karty na své obrázky (na pomalé síti se dočtou až v balíku). */
const IMAGES_LIMIT = 2600;
/** Když do té doby není ani začátek balíku, čeká se dál (ms); zbytek se dočte, než na něj přijde řada. */
const FIRST_IMAGES_LIMIT = 9000;
const FIRST_IMAGES = 3;
/** Zvuk napětí hraje od roztržení, dokud karty nevyjedou. */
const TEAR_CHARGE_MS = 1100;

/** Výběr sady z neotevřených balíčků. */
async function renderInventory(root: HTMLElement) {
  const sets = await loadSets();
  const packs = getState().packs;
  const owned = sets.filter((s) => packs[s.id]);
  root.append(h("h1", null, t.open.inventoryTitle));
  if (owned.length === 0) {
    root.append(
      emptyState("packs", t.open.noPacks, h("a", { class: "btn btn--primary", href: "#/shop" }, t.common.toShop)),
    );
    return;
  }
  owned.forEach((s) => prefetchPackArt(s.id));
  // Balíčky podle éry (sady jsou od nejnovější).
  for (const { series, items } of groupBySeries(owned, (s) => s.series)) {
    root.append(h("h2", null, series), h("ul", { class: "own-list" }, ...items.map((s) => ownPacks(s, packs[s.id]))));
  }
}

/** Balíčky jedné sady: hromádka v kapse v barvě sady, pod ní počet a jméno. Klepnout jde kamkoli. */
function ownPacks(set: SetInfo, count: number): HTMLElement {
  // Pod prvním balíčkem vykukují další (nejvýš dva), aby byla hromádka vidět i bez čísla.
  const under = Array.from({ length: Math.min(count - 1, 2) }, () => {
    const img = h("img", { class: "own__under", src: packArtUrl(set.id) ?? "", alt: "", loading: "lazy", decoding: "async", draggable: "false" });
    img.addEventListener("error", () => img.remove());
    return img;
  });
  const open = () => {
    unlockAudio();
    location.hash = `#/open/${set.id}`;
  };
  const pocket = packPocket({
    pack: [h("span", { class: "own__pile" }, ...under, packThumb(set))],
    label: t.kit.open,
    caption: h("span", { class: "own__about" }, num(count), h("span", { class: "t-name" }, set.name)),
    onopen: open,
  });
  pocket.el.setAttribute("aria-label", `${t.kit.openPack}, ${set.name}, ${t.kit.atHome(count)}`);
  return h("li", { class: "own themed", style: setStyle(set.id) }, pocket.el);
}

export async function renderOpen(root: HTMLElement, setId?: string) {
  if (!setId) return renderInventory(root);
  // fotka obalu se stahuje souběžně s daty sady
  preparePack(setId);
  const sets = await loadSets();
  const set = sets.find((s) => s.id === setId);
  if (!set) {
    root.append(h("p", { class: "empty" }, t.common.unknownSet));
    return;
  }
  const [pools, cards] = await Promise.all([loadPools(set.id), loadCards(set.id)]);
  new OpeningStage(root, set, pools, new Map(cards.map((c) => [c.id, c])), cards).showPack();
}

/**
 * Přehrání god packu ze Síně slávy (#/replay/<čas otevření>): stejné roztržení
 * a odhalování se stejnými kartami, ale nic se nezapisuje (sbírka, statistiky, zásoba).
 */
export async function renderReplay(root: HTMLElement, at?: string) {
  const record = getState().hallOfFame.find((r) => String(r.at) === at);
  if (record) preparePack(record.setId);
  const sets = await loadSets();
  const set = record && sets.find((s) => s.id === record.setId);
  if (!record || !set) {
    root.append(h("p", { class: "empty" }, t.open.notInHall));
    return;
  }
  setTheme(set.id);
  // Karty balíčku jsou v souboru jeho sady, i ty z podsad (Classic Collection má id
  // me55c-…, ale soubor me55c.json neexistuje – podle id karty se načítat nedá).
  const cards = await loadCards(set.id);
  const byId = new Map(cards.map((c): [string, Card] => [c.id, c]));
  const replay = fromSealed(record, byId);
  if (!replay) {
    root.append(h("p", { class: "empty" }, t.open.replayLoadFailed));
    return;
  }
  new OpeningStage(root, set, await loadPools(set.id), byId, cards, replay).showPack();
}

class OpeningStage {
  private stage = h("div", { class: "stage" });
  private controls = h("div", { class: "stage__controls" });
  private remaining = h("p", { class: "open-head__left" });
  /** Hodnota odhalených karet během otevírání (v horním řádku, na pevném místě). */
  private value = h("div", { class: "pile-value hidden" });
  private head = h("section", { class: "open-head" });
  /** Tma, ve které se balíček otevírá: světlo z trhliny a odhalení na ni potřebují dopadat. */
  private night = h("div", { class: "night" });
  /** Obsah dalšího balíčku, vylosovaný dopředu, aby se obrázky karet stáhly ještě před roztržením. */
  private pending: PulledCard[] | null = null;
  /** Základní energie navíc pro další balíček (jen na ukázku, do sbírky nejde). */
  private energy: Card | null = null;
  /** 3D model balíčku (WebGL) – jeden pro celou obrazovku; null = WebGL není, undefined = zatím nezkoušeno. */
  private model: PackModel | null | undefined = undefined;
  /** Světlo z trhliny právě otevíraného balíčku. */
  private light: PackLight | undefined;
  /** Co udělá klávesa na aktuálním kroku (balíček / karty). */
  private keys: ((e: KeyboardEvent) => boolean) | null = null;

  constructor(
    private root: HTMLElement,
    private set: SetInfo,
    private pools: Map<string, Card[]>,
    private byId: Map<string, Card>,
    /** Karty sady v pořadí seznamu. */
    private list: Card[],
    /** Přehrávání god packu ze Síně slávy: pevné karty, nic se nezapisuje. */
    private replay: PulledCard[] | null = null,
  ) {
    // Klávesnice: Enter / mezerník roztrhne balíček, otočí nebo odhodí kartu,
    // šipky ji odhodí do strany. Posluchač se odpojí po odchodu z obrazovky.
    const onKey = (e: KeyboardEvent) => {
      if (!this.root.isConnected) {
        document.removeEventListener("keydown", onKey);
        return;
      }
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest("button, a, input, select, textarea") || document.querySelector(".modal, .viewer")) return;
      if (this.keys?.(e)) e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    this.head.append(h("div", null, h("h1", null, set.name), this.remaining), this.value);
    root.classList.add("opening");
    root.append(this.night, this.head, this.stage, this.controls);
  }

  private left = () => (this.replay ? 1 : (getState().packs[this.set.id] ?? 0));

  private updateRemaining() {
    this.remaining.textContent = this.replay ? t.open.replaying : t.kit.left(this.left());
    this.remaining.classList.toggle("hidden", this.left() === 0);
  }

  showPack() {
    // Hodnota má v horním řádku místo od začátku: kdyby přibyla až s kartami, celá scéna by
    // při otevření poskočila.
    this.value.replaceChildren(h("span", null, t.open.packValue), h("strong", { class: "t-fig" }, "–"));
    this.value.classList.toggle("hidden", this.left() === 0);
    this.head.classList.remove("open-head--summary");
    this.night.classList.toggle("night--off", this.left() === 0);
    this.updateRemaining();
    clear(this.stage);
    clear(this.controls);
    this.controls.className = "stage__controls";
    this.light?.el.remove();
    this.light = undefined;
    if (this.left() === 0) {
      this.stage.append(
        emptyState(
          "packs",
          t.open.soldOut,
          h("a", { class: "btn btn--primary", href: `#/shop/${this.set.id}` }, t.open.getMore),
          h("a", { class: "btn", href: `#/album/${this.set.id}` }, t.common.toAlbum),
        ),
      );
      return;
    }

    // Balíček vybraný z regálu má obsah daný předem (a s ním i tajný náznak).
    const sealed = this.replay ?? this.sealedCards();
    this.prepare();
    const hintLvl = sealed ? hintLevel(sealed) : 0;
    const hint = h("p", { class: "stage__hint" }, t.open.packHint);

    let done = false;
    const once = (fn: () => void) => () => {
      if (done) return;
      done = true;
      fn();
    };
    let target: PackModel | HTMLElement | null = null;
    const tear = once(() => {
      sfxTear();
      hint.remove();
      if (target) this.open(target);
    });

    // Skutečný 3D model (WebGL), jeden pro celou obrazovku: u dalšího balíčku se jen
    // vrátí do výchozího stavu. Bez WebGL starší balíček poskládaný z CSS vrstev.
    if (this.model?.usable()) this.model.reset({ hint: hintLvl, onTear: tear, arrive: true });
    else if (this.model !== null) {
      this.model = createPackModel(this.set, {
        hint: hintLvl,
        onTear: tear,
        onPointerDown: unlockAudio,
        onCut: sfxRip,
        onProgress: (cut, dir) => this.light?.progress(cut, dir),
        arrive: true,
        alive: () => this.root.isConnected,
      });
    }
    const model = this.model;
    target = model ?? cssPack(this.set, hintLvl, tear);
    if (model) this.light = createPackLight(model.el);
    this.stage.append(
      h("div", { class: "stage__ambient" }),
      h("div", { class: "pack-wrap" }, model ? model.el : (target as HTMLElement)),
      hint,
    );
    this.keys = (e) => {
      if (e.key !== "Enter" && e.key !== " ") return false;
      unlockAudio();
      tear();
      return true;
    };

    append(this.controls, [
      this.replay
        ? h("a", { class: "btn", href: "#/stats" }, t.common.backToHall)
        : h("button", { class: "btn", onclick: once(() => (unlockAudio(), this.quickOpen(1))) }, t.open.quickOpen),
      !this.replay && this.left() > 1
        ? h("button", { class: "btn", onclick: once(() => (unlockAudio(), this.quickOpen(this.left()))) }, t.open.openAll(this.left()))
        : null,
    ]);
  }

  /** Obsah dalšího balíčku vybraného z regálu, pokud nějaký čeká. */
  private sealedCards(): PulledCard[] | null {
    const next = nextSealed(this.set.id);
    return next ? fromSealed(next, this.byId) : null;
  }

  /**
   * Vylosuje obsah dalšího balíčku dopředu (bez zápisu do sbírky) a začne stahovat
   * obrázky jeho karet. Do sbírky se zapíše až při roztržení (draw).
   */
  private prepare() {
    // ceny rozhodují o nejlepší kartě přehledu, ať jsou stažené včas
    void loadSetPrices([this.set.id]);
    warmSummary();
    if (this.replay) {
      preload([...this.replay.map((c) => c.card.img), CARD_BACK_URL]);
      return;
    }
    if (this.pending || this.left() === 0) return;
    this.energy = drawLooseEnergy(this.set.id);
    this.pending = this.sealedCards() ?? openPack(packProfile(this.set.id), this.pools);
    preload([...this.pending.map((c) => c.card.img), CARD_BACK_URL, ...(this.energy ? [this.energy.img] : [])]);
  }

  private draw(): { cards: PulledCard[]; fresh: Set<string> } {
    if (this.replay) return { cards: this.replay, fresh: new Set() };
    const cards = this.pending ?? this.sealedCards() ?? openPack(packProfile(this.set.id), this.pools);
    this.pending = null;
    const fresh = recordOpening(this.set.id, cards);
    this.updateRemaining();
    return { cards, fresh };
  }

  private async open(target: PackModel | HTMLElement) {
    clear(this.controls);
    const { cards, fresh } = this.draw();
    const images = cards.map((c) => c.card.img);
    const imagesReady = preload(images);
    const firstReady = preload(images.slice(0, FIRST_IMAGES));
    void preload([CARD_BACK_URL]);

    let torn: Promise<void>;
    if (target instanceof HTMLElement) {
      target.classList.remove("pack3d--idle");
      target.classList.add("pack3d--torn");
      torn = animationEnd(target.querySelector(".pack3d__piece--main")!, 1400);
    } else {
      torn = target.tear();
      // světlo z trhliny se rozhoří a přejde do barvy nejvzácnější karty
      this.light?.burst(cards);
      const tier = this.light?.tier ?? 0;
      if (tier >= 2 && !prefersReducedMotion()) sfxCharge(tier, TEAR_CHARGE_MS);
      if (prefersReducedMotion()) {
        // klidný režim: balíček se jen rozplyne
        torn = target.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "forwards" }).finished.then((a) => a.cancel());
      }
    }
    await Promise.race([Promise.all([torn, imagesReady]), sleep(IMAGES_LIMIT)]);
    if (!this.root.isConnected) return;
    // pomalá síť: karty počkají v obalu, ať nevyjedou prázdné
    const waiting = setTimeout(() => this.stage.append(h("p", { class: "stage__hint", role: "status" }, t.open.loadingCards)), 150);
    await Promise.race([firstReady, sleep(FIRST_IMAGES_LIMIT)]);
    clearTimeout(waiting);
    if (!this.root.isConnected) return;
    // 3D obal zůstane a karty z něj vyjedou (CSS balík bez WebGL už je pryč)
    this.reveal(cards, fresh, target instanceof HTMLElement ? undefined : target, this.light);
  }

  private reveal(drawn: PulledCard[], fresh: Set<string>, model?: PackModel, light?: PackLight) {
    // god pack energii navíc nemá: jen samé vzácné karty
    const energy = this.energy && !isGodPack(drawn) ? [{ card: this.energy, variant: "normal" as const }] : [];
    const cards = energyFirst([...drawn, ...energy]);
    showPile(
      {
        stage: this.stage,
        controls: this.controls,
        setKeys: (fn) => (this.keys = fn),
        // karty z balíku přejedou na svá místa v přehledu
        done: () => void this.summary(drawn, fresh, gatherPile(this.stage, cards)),
        value: this.value,
        pack: model && { el: model.el, ratio: packRatio(this.set.id), drop: () => model.drop(), light },
      },
      cards,
      fresh,
    );
  }

  /** Otevře více balíčků naráz bez animace a ukáže souhrn. */
  private quickOpen(count: number) {
    count = Math.min(count, this.left());
    // Obsah všech balíčků: připravený první, pak vybrané z regálu (v pořadí), zbytek naslepo.
    const sealed = getState().sealed[this.set.id] ?? [];
    const packs: PulledCard[][] = [];
    for (let i = 0; i < count; i++) {
      const fromShelf = sealed[i] ? fromSealed(sealed[i], this.byId) : null;
      packs.push((i === 0 ? this.pending : null) ?? fromShelf ?? openPack(packProfile(this.set.id), this.pools));
    }
    this.pending = null;
    const freshSets = recordOpenings(this.set.id, packs);
    const all = packs.flat();
    const fresh = new Set(freshSets.flatMap((f) => [...f]));
    const godPacks = packs.filter(isGodPack).length;
    void this.summary(all, fresh, new Map(), count, godPacks);
    // Fanfára podle nejvzácnější karty ze všech otevřených balíčků (god pack má nejsilnější).
    const best = Math.max(-1, ...all.filter((c) => rarityInfo(c.card.rarity).hit).map((c) => rarityInfo(c.card.rarity).rank));
    if (godPacks) sfxGodPack();
    else if (best >= 0) sfxHit(best);
  }

  private async summary(cards: PulledCard[], fresh: Set<string>, origins: Origins, packs = 1, godPacks = packs === 1 && isGodPack(cards) ? 1 : 0) {
    const loading: Promise<Record<string, CardPrice>> = loadSetPrices([...new Set(cards.map((c) => setIdOfCard(c.card.id)))]).catch(() => ({}));
    // ceny bývají stažené už z odhalování; na pomalé síti se na ně nečeká a doplní se později
    const prices = await Promise.race([loading, sleep(0).then(() => null)]);
    if (!this.root.isConnected) return;
    this.value.classList.add("hidden");
    this.remaining.classList.add("hidden");
    this.head.classList.add("open-head--summary");
    this.night.classList.add("night--off");
    await showSummary(
      {
        stage: this.stage,
        controls: this.controls,
        set: this.set,
        list: this.list,
        replay: Boolean(this.replay),
        left: this.left,
        next: () => this.showPack(),
        setKeys: (fn) => (this.keys = fn),
      },
      { cards, fresh, packs, godPacks, prices, loading, origins },
    );
    // Další balíček se připraví (a jeho karty stáhnou), až je zápis dohraný a hráč si přehled prohlíží.
    if (this.root.isConnected) this.prepare();
  }
}
