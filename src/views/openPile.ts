// Balík karet po roztržení balíčku: karty vyjedou z obalu (3D model leží nad balíkem
// a zakrývá jeho spodek, pak sjede dolů). Horní karta sleduje prst (drží se tam, kde jsi ji
// chytil) a odletí švihem jeho rychlostí nebo odtažením; klepnutí ji odhodí do strany. Další
// karta je hned na řadě, na let předchozí se nečeká. Vzácné karty jsou lícem nahoru: zpoza
// horní karty prosvítá barva rarity karty pod ní a efekty (src/ui/reveal.ts) přijdou, když se
// dostane nahoru – od úrovně 2 po krátkém nabití, které jde klepnutím přeskočit.
import { setIdOfCard } from "../data";
import { isLooseEnergy } from "../energy";
import { t } from "../i18n";
import { rarityInfo, VARIANT_LABEL } from "../odds";
import { isGodPack, isPlainEnergy } from "../pack";
import { addPrice, formatEur, formatUsd, loadSetPrices, type PriceTotal, variantPrice } from "../prices";
import { collectionKey } from "../store";
import type { PulledCard } from "../types";
import { clear, h, prefersReducedMotion, sleep } from "../ui/dom";
import { cardEl, enableFoil, enableTilt, type TiltControl } from "../ui/holo";
import { num, rarityMark } from "../ui/kit";
import { EASE, keyframes, type Path, type Pose, REST, springBack, throwPath } from "../ui/motion";
import type { PackLight } from "../ui/packLight";
import {
  burst,
  calmReveal,
  charge,
  CHARGE_MS,
  clearReveal,
  glint,
  glitter,
  type RevealTarget,
  tierOf,
  veil,
  wash,
} from "../ui/reveal";
import { sfxCharge, sfxDeal, sfxFlip, sfxGodPack, sfxHit, sfxSwipe, unlockAudio } from "../ui/sfx";
import { openCardViewer } from "./cardModal";

export interface PileContext {
  stage: HTMLElement;
  controls: HTMLElement;
  /** Nastaví, co dělají klávesy (Enter / mezerník / šipka nahoru). */
  setKeys(handler: (e: KeyboardEvent) => boolean): void;
  /** Všechny karty jsou v ruce a hráč pokračuje, nebo přeskočil: přehled. */
  done(): void;
  /** Místo pro hodnotu odhalených karet (horní řádek obrazovky). */
  value?: HTMLElement;
  /** Roztržený 3D obal, ze kterého karty vyjedou (bez WebGL chybí, karty pak vyjedou zespodu). */
  pack?: { el: HTMLElement; ratio: number; drop(): Promise<void>; light?: PackLight };
}

/** Řez pod horním zataveným okrajem a rezerva obdélníku 3D modelu (stejné jako v packModel.ts). */
const CUT_V = 0.095;
const PACK_HEIGHT = 0.84;

// Úvod (ms od roztržení): balík přejede na své místo, karty během toho vyjíždějí a obal
// odjíždí dřív, než dojedou – jednotlivé kroky se překrývají, nic na sebe nečeká.
const ZOOM_MS = 520;
const RISE_DELAY = 170;
const RISE_MS = 480;
const DROP_AT = 520;
/** O kolik pomaleji karty vyjíždějí ve světle vzácné karty. */
const LIGHT_HOLD = [0, 0, 80, 190, 280];
/** Karty jdou odhazovat, jakmile obal začne odjíždět. */
const READY_AFTER_DROP = 200;
/** Přeložení energie zezadu dopředu (ms). */
const ENERGY_MS = 860;
/** Po odhalení vzácné karty se chvíli nedá odhodit (aby neodletěla rozjetým klepáním). */
const GUARD_MS = [0, 0, 180, 420, 600];

const transform = (p: Pose, z: number, scale = 1) =>
  `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, ${z.toFixed(1)}px) rotateZ(${p.rot.toFixed(2)}deg) scale(${scale.toFixed(3)})`;

export function showPile(ctx: PileContext, cards: PulledCard[], fresh: Set<string>) {
  const { stage } = ctx;
  // kde byl obal před roztržením (z té polohy a velikosti balík plynule přejede)
  const packFrom = ctx.pack?.el.isConnected ? ctx.pack.el.getBoundingClientRect() : null;
  clear(stage);
  const reduced = prefersReducedMotion();
  const fromPack = Boolean(ctx.pack) && !reduced;
  const counter = h("div", { class: "stage__counter" });
  const hint = h("p", { class: "stage__hint" });
  const stack = h("div", { class: "pile__stack" });
  const aura = h("div", { class: "pile__aura" });
  const light = ctx.pack?.light;
  const pile = h("div", { class: `pile${fromPack || reduced ? "" : " pile--rise-in"}` }, aura, stack);
  // Hodnota odhalených karet: v horním řádku obrazovky, na pevném místě
  const valueAmount = h("strong", { class: "t-fig" }, "–");
  const value = ctx.value ?? h("div", { class: "pile-value" });
  value.replaceChildren(h("span", null, t.open.packValue), valueAmount);
  value.classList.remove("hidden");
  // čtečka: co právě přišlo nahoru (vzácná karta až po odhalení)
  const spoken = h("p", { class: "visually-hidden", role: "status" });
  stage.append(h("div", { class: "stage__ambient" }), pile, counter, hint, spoken);
  if (!ctx.value) stage.prepend(value);

  const n = cards.length;
  const infos = cards.map((c) => rarityInfo(c.card.rarity));
  const tiers = infos.map((info) => tierOf(info.rank));
  const items = cards.map((pulled, i) => {
    const info = infos[i];
    const isNew = fresh.has(collectionKey(pulled.card.id, pulled.variant));
    const item = h(
      "div",
      {
        class: `pile__item${info.hit ? " is-hit" : ""} tier-${tiers[i]}`,
        style: `--rc: ${info.color}; --i: ${i}`,
        dataset: { rarity: pulled.card.rarity },
      },
      h(
        "div",
        { class: "flip" },
        h("div", { class: "flip__front" }, cardEl(pulled.card, pulled.variant)),
      ),
      h(
        "div",
        { class: "pile__tag" },
        info.hit ? h("span", { class: "pile__rarity" }, rarityMark(pulled.card.rarity), pulled.card.rarity) : null,
        pulled.variant !== "normal" ? h("span", null, VARIANT_LABEL[pulled.variant]) : null,
        isNew ? h("b", null, t.kit.fresh) : null,
        isLooseEnergy(pulled.card) ? h("span", null, t.open.looseEnergy) : null,
      ),
    );
    // závoj je uvnitř karty, aby se nakláněl s ní
    if (info.hit && tiers[i] >= 2 && !reduced) item.querySelector(".pcard__inner")!.append(veil(info.color, tiers[i]));
    // karty hlouběji v balíku se nekreslí, obrázek ale musí být připravený
    const img = item.querySelector("img")!;
    img.loading = "eager";
    img.decode().catch(() => undefined);
    stack.append(item);
    return item;
  });
  const cardOf = (i: number) => items[i].querySelector<HTMLElement>(".pcard")!;
  const target = (i: number): RevealTarget => ({ stage, pile, item: items[i], tier: tiers[i], color: infos[i].color, name: cards[i].card.rarity });

  let index = 0;
  /** Úvod ještě běží, nebo už je konec: s kartami se nedá hýbat. */
  let busy = true;
  let ended = false;
  let guardUntil = 0;
  /** Běží nabíjení vzácné karty; zavolání ho přeskočí rovnou k odhalení. */
  let skipCharge: (() => void) | null = null;
  /** Prvky pod balíkem schované během úvodu. */
  let hidden: Animation[] = [];
  const width = () => pile.clientWidth || 1;
  const height = () => pile.clientHeight || 1;

  let dragging = false;
  // balík se naklání jako celek, lesk a jemnější náklon má jen horní karta
  enableTilt(pile, { enabled: () => !dragging && !busy });
  let foil: TiltControl | null = null;

  /** Kolik energií je na začátku; v obalu leží vzadu a dopředu se přeloží až po vyjetí karet. */
  const energies = reduced ? 0 : cards.filter(isPlainEnergy).length;
  let energyBehind = energies > 0 && energies < n;
  /** Dokončí přeložení energie hned (klepnutí, přeskočení na přehled). */
  let settleEnergy: (() => void) | null = null;

  // Pořadí v ruce: vepředu karta, která je na řadě, pod ní další; hlubší se nekreslí.
  const layout = () => {
    items.forEach((item, i) => {
      const d = energyBehind ? (i - energies + n) % n : i - index;
      if (d < 0) return;
      item.style.setProperty("--z", `${-Math.min(d, 3) * 16}px`);
      item.style.zIndex = String(n - d);
      item.classList.toggle("is-current", d === 0);
      item.classList.toggle("is-deep", d > 2);
    });
    if (index < n) {
      foil?.off();
      foil = enableTilt(cardOf(index), { enabled: () => !dragging && !busy });
      if (infos[index].hit) enableFoil(cardOf(index), cards[index].card, cards[index].variant);
    }
    counter.replaceChildren(num(Math.min(index + 1, n)), " ", h("span", null, t.kit.of(n)));
    // napětí: zpoza horní karty prosvítá barva vzácné karty, která je pod ní (vzácná horní
    // karta má vlastní halo, tam se ukáže až při tahu)
    const next = infos[index + 1];
    const tease = Boolean(next?.hit);
    pile.classList.toggle("pile--tease", tease);
    pile.classList.toggle("pile--quiet", Boolean(infos[index]?.hit));
    pile.classList.remove("pile--pulling");
    aura.style.opacity = "";
    for (const tier of [1, 2, 3, 4]) pile.classList.toggle(`pile--tier-${tier}`, tease && tiers[index + 1] === tier);
    if (tease) pile.style.setProperty("--tease", next.color);
  };
  layout();
  hint.textContent = t.open.pileHint;

  // --- Hodnota balíčku: přičítá se, jak se karty dostávají nahoru ---------------------
  let prices: Awaited<ReturnType<typeof loadSetPrices>> | null = null;
  let shown = -1;
  const updateValue = (pop: boolean) => {
    if (!prices) return;
    const sum: PriceTotal = {};
    for (let i = 0; i <= Math.min(shown, n - 1); i++) addPrice(sum, variantPrice(prices[cards[i].card.id], cards[i].variant));
    valueAmount.textContent = shown < 0 ? "–" : sum.eur === undefined && sum.usd !== undefined ? formatUsd(sum.usd) : formatEur(sum.eur);
    if (!pop || reduced) return;
    // dražší karta (aspoň 2 €/$): hodnota poskočí výrazněji
    const card = variantPrice(prices[cards[shown].card.id], cards[shown].variant);
    const big = (card.eur ?? card.usd ?? 0) >= 2;
    valueAmount.animate([{ transform: `scale(${big ? 1.3 : 1.08})` }, { transform: "scale(1)" }], {
      duration: big ? 600 : 280,
      easing: EASE.out,
    });
  };
  loadSetPrices([...new Set(cards.map((c) => setIdOfCard(c.card.id)))]).then((p) => {
    prices = p;
    // žádná karta cenu nemá: hodnota se neukazuje
    if (!cards.some((c) => p[c.card.id])) value.classList.add("hidden");
    updateValue(false);
  });

  // --- Karta nahoře ----------------------------------------------------------------------

  // God pack se předem neprozradí: záře, vějíř a nápis až po odhalení poslední karty.
  const god = isGodPack(cards);
  let godAnnounced = false;
  const announceGod = () => {
    if (!god || godAnnounced || !pile.isConnected) return;
    godAnnounced = true;
    clearReveal(stage);
    pile.classList.add("pile--god");
    // chvíli jen oslava, ať ji rozjeté klepání nepřeskočí
    guardUntil = performance.now() + 1400;
    godBanner(stage, reduced);
    if (!reduced) {
      wash(stage, "#ffd65a", 0.7, 1900);
      glitter(stage, "#ffd65a", 30);
      fan(items, throwSide, width());
    }
  };

  /** Karta, která se právě dostala nahoru: u vzácné nabití a odhalení, u poslední ohlášení god packu. */
  const reveal = async () => {
    const i = index;
    const tier = tiers[i];
    const count = () => {
      shown = i;
      updateValue(true);
      const { card, variant } = cards[i];
      const isNew = fresh.has(collectionKey(card.id, variant));
      spoken.textContent = [card.name, card.rarity, variant !== "normal" && VARIANT_LABEL[variant], isNew && t.kit.fresh].filter(Boolean).join(", ");
    };
    if (!infos[i].hit) {
      count();
      if (!reduced && infos[i].shine !== "none" && i > 0) glint(items[i]);
      else if (!reduced && cards[i].variant !== "normal") glint(items[i]);
      return;
    }
    if (tier >= 2 && !reduced) {
      items[i].classList.add("is-charging");
      sfxCharge(tier, CHARGE_MS[tier]);
      const discharge = charge(target(i));
      await Promise.race([sleep(CHARGE_MS[tier]), new Promise<void>((r) => (skipCharge = r))]);
      skipCharge = null;
      if (!pile.isConnected || ended) return;
      discharge();
      items[i].classList.remove("is-charging");
    }
    guardUntil = performance.now() + (reduced ? 0 : GUARD_MS[tier]);
    count();
    // vzácnou kartu si hráč nejspíš prohlédne zblízka: velký obrázek se stáhne už teď
    new Image().src = cards[i].card.imgLarge;
    sfxHit(infos[i].rank);
    if (reduced) calmReveal(target(i));
    else {
      burst(target(i));
      // karta se sama jednou předvede: natočí se a fólie se rozehraje
      if (tier >= 2) foil?.show([0, 0, 1500, 2400, 3200][tier], [0, 0, 0.42, 0.62, 0.78][tier]);
    }
    if (i === n - 1 && god) {
      // nejdřív dozní efekty poslední karty
      await sleep(reduced ? 600 : 1500);
      if (index === i && !ended) announceGod();
    }
  };

  const finish = () => {
    if (ended) return;
    ended = true;
    busy = true;
    clearTimeout(holdTimer);
    settleEnergy?.();
    foil?.off();
    hidden.forEach((a) => a.cancel());
    ctx.done();
  };

  /** Strana, kam karta odletěla (odtud se vrací do vějíře god packu a do přehledu). */
  const throwSide: number[] = [];

  /** Odhození horní karty: odletí z pózy, ve které je, rychlostí prstu (px/ms) a zmizí. */
  const throwAway = (from: Pose, vx: number, vy: number) => {
    const i = index;
    const item = items[i];
    sfxSwipe(vx < 0 ? -1 : 1);
    if (i === n - 1) {
      // poslední karta neodletí: přejede rovnou na své místo v přehledu (openFinale.ts)
      finish();
      return;
    }
    throwSide[i] = vx < 0 ? -1 : 1;
    item.dataset.side = String(throwSide[i]);
    item.classList.add("is-pulled", "is-dragging");
    item.classList.remove("is-current");
    if (infos[i].hit) clearReveal(stage);
    const gone = () => {
      item.classList.add("is-gone");
      item.classList.remove("is-pulled", "is-dragging");
      item.querySelectorAll(".fx-halo, .fx-dust").forEach((el) => el.remove());
      item.style.transform = "";
    };
    if (reduced) {
      item.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).finished.then(gone, gone);
    } else {
      const path = throwPath(from, vx, vy, innerWidth / 2 + 0.75 * height());
      item
        .animate(
          keyframes(path, (p, k) => ({ transform: transform(p, 6 + 40 * k, 1.02), opacity: k < 0.75 ? 1 : (1 - k) * 4 })),
          { duration: path.duration, fill: "forwards" },
        )
        .finished.then((a) => {
          gone();
          a.cancel();
        }, gone);
    }
    index++;
    layout();
    reveal();
  };

  /** Klepnutí / klávesa: přeskočí nabíjení, jinak horní karta odletí do strany. */
  const advance = (dir = -1) => {
    if (settleEnergy) return settleEnergy();
    if (skipCharge) return skipCharge();
    if (busy || index >= n || performance.now() < guardUntil) return;
    // god pack: klepnutí před ohlášením ho neuteče, ale spustí
    if (index === n - 1 && god && !godAnnounced) return announceGod();
    throwAway(REST, dir * 0.9, -0.2);
  };

  // --- Prst: karta se drží tam, kde jsi ji chytil, a natáčí se podle místa úchopu ----------
  let drag: {
    item: HTMLElement;
    x0: number;
    y0: number;
    grabY: number;
    moved: boolean;
    start: Pose;
    pose: Pose;
    samples: { x: number; y: number; t: number }[];
  } | null = null;
  /** Puštěná karta, která se vrací na balík (jde ji v letu znovu chytit). */
  let returning: { item: HTMLElement; anim: Animation; path: Path } | null = null;
  // Podržení (bez pohybu) otevře horní kartu ve 3D přes celou obrazovku.
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  const cancelHold = () => {
    clearTimeout(holdTimer);
    items[index]?.classList.remove("is-holding");
  };
  pile.addEventListener("pointerdown", (e) => {
    unlockAudio();
    if (settleEnergy) return settleEnergy();
    if (skipCharge) return skipCharge();
    if (busy || index >= n || drag) return;
    cancelHold();
    const held = index;
    const item = items[held];
    const r = pile.getBoundingClientRect();
    let start = REST;
    if (returning?.item === item) {
      start = returning.path.at(Number(returning.anim.currentTime ?? 0));
      item.style.transform = transform(start, 6, 1.02);
      returning.anim.cancel();
    } else {
      // karta se otáčí kolem místa, kde ji prst drží, takže mu zůstane přesně pod prstem
      item.style.transformOrigin = `${e.clientX - r.left}px ${e.clientY - r.top}px`;
      item.classList.add("is-holding");
      holdTimer = setTimeout(() => {
        item.classList.remove("is-holding");
        if (!drag || drag.moved || index !== held) return;
        drag = null;
        zoomToViewer(cardOf(held), cards[held], reduced);
      }, 450);
    }
    returning = null;
    drag = {
      item,
      x0: e.clientX,
      y0: e.clientY,
      grabY: (e.clientY - r.top) / r.height - 0.5,
      moved: false,
      start,
      pose: start,
      samples: [{ x: e.clientX, y: e.clientY, t: performance.now() }],
    };
    pile.setPointerCapture(e.pointerId);
  });
  pile.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x0;
    const dy = e.clientY - drag.y0;
    const dist = Math.hypot(dx, dy);
    if (!drag.moved && dist < 6) return;
    if (!drag.moved) {
      drag.moved = true;
      dragging = true;
      cancelHold();
      drag.item.classList.add("is-pulled", "is-dragging");
      // pod kartou čeká vzácná: záře se při tahu rozhoří
      if (pile.classList.contains("pile--tease")) pile.classList.add("pile--pulling");
    }
    const now = performance.now();
    drag.samples.push({ x: e.clientX, y: e.clientY, t: now });
    while (drag.samples.length > 2 && now - drag.samples[0].t > 90) drag.samples.shift();
    // prvních 6 px se čekalo, jestli nejde o klepnutí: karta je dožene plynule, neposkočí
    const catchUp = Math.min(1, (dist - 6) / 30 + 0.25);
    // chycená nad středem se při tahu do strany natáčí jedním směrem, pod středem druhým
    const rot = Math.max(-22, Math.min(22, (dx / width()) * 18 * (drag.grabY < 0 ? 1 : -1)));
    drag.pose = { x: drag.start.x + dx * catchUp, y: drag.start.y + dy * catchUp, rot: drag.start.rot + rot };
    drag.item.style.transform = transform(drag.pose, 6, 1.02);
    if (reduced) return;
    foil?.aim({ x: 0.5 + Math.max(-0.35, Math.min(0.35, (dx / width()) * 0.6)), y: 0.5 + Math.max(-0.3, Math.min(0.3, (dy / height()) * 0.6)) });
    if (pile.classList.contains("pile--pulling")) aura.style.opacity = String(Math.min(1, 0.45 + dist / (0.5 * width())));
  });
  const release = () => {
    cancelHold();
    if (!drag) return;
    const d = drag;
    drag = null;
    dragging = false;
    pile.classList.remove("pile--pulling");
    aura.style.opacity = "";
    if (!d.moved && d.start === REST) {
      advance();
      return;
    }
    // stojící prst před puštěním: rychlost ze starých vzorků neplatí
    const last = d.samples[d.samples.length - 1];
    const first = d.samples.find((s) => last.t - s.t <= 60) ?? last;
    const still = performance.now() - last.t > 70;
    const dt = Math.max(8, last.t - first.t);
    const vx = still ? 0 : (last.x - first.x) / dt;
    const vy = still ? 0 : (last.y - first.y) / dt;
    const moved = Math.max(Math.abs(d.pose.x) / width(), Math.abs(d.pose.y) / height());
    const guarded = performance.now() < guardUntil || (index === n - 1 && god && !godAnnounced);
    // odletí švihem (směr švihu), nebo když je odtažená aspoň o třetinu (směr tahu)
    if (!guarded && Math.hypot(vx, vy) > 0.5) return throwAway(d.pose, vx, vy);
    if (!guarded && moved >= 0.35) {
      const len = Math.hypot(d.pose.x, d.pose.y);
      return throwAway(d.pose, (d.pose.x / len) * 0.6, (d.pose.y / len) * 0.6);
    }
    // málo: pružně se vrátí na balík
    foil?.aim(null);
    d.item.style.transform = "";
    const path = springBack(d.pose, vx * 0.5, vy * 0.5);
    const settle = () => {
      if (returning?.item === d.item) returning = null;
      if (drag?.item !== d.item) d.item.classList.remove("is-dragging", "is-pulled");
    };
    if (reduced) return settle();
    const anim = d.item.animate(
      keyframes(path, (p, k) => ({ transform: transform(p, 6 * (1 - k), 1.02 - 0.02 * k) }), 16),
      { duration: path.duration },
    );
    returning = { item: d.item, anim, path };
    anim.finished.then(settle, () => undefined);
  };
  pile.addEventListener("pointerup", release);
  pile.addEventListener("pointercancel", release);
  ctx.setKeys((e) => {
    if (e.key === "Enter" || e.key === " ") advance(-1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") advance(e.key === "ArrowLeft" ? -1 : 1);
    else return false;
    return true;
  });
  ctx.controls.append(h("button", { class: "btn", onclick: finish }, t.open.skip));

  /**
   * Energie zezadu dopředu, jak se to dělá se skutečným balíčkem: balík uhne doleva, energie vyjede
   * zpoza něj doprava a položí se navrch. V krajní poloze se nepřekrývají, takže výměna není vidět.
   */
  const moveEnergy = () =>
    new Promise<void>((resolve) => {
      const moving = items.slice(0, energies);
      const pose = (x: number, z: number, rot: number) => `translate3d(${x}%, 0, ${z}px) rotateZ(${rot}deg)`;
      const timing = { duration: ENERGY_MS, fill: "both" as const };
      const runs = moving.map((item, i) => {
        item.classList.remove("is-deep");
        item.classList.add("is-pulled");
        const back = -48 - (i + 1) * 4;
        const front = 24 - i * 4;
        return item.animate(
          [
            { transform: pose(0, back, 0), easing: "cubic-bezier(0.4, 0, 0.3, 1)" },
            { transform: pose(106 + i * 3, back, 5 + i * 3), offset: 0.46, easing: "linear" },
            { transform: pose(106 + i * 3, front, 5 + i * 3), offset: 0.5, easing: "cubic-bezier(0.35, 0, 0.2, 1)" },
            { transform: pose(0, -i * 16, 0) },
          ],
          timing,
        );
      });
      runs.push(
        stack.animate([{ translate: "0 0", easing: "cubic-bezier(0.4, 0, 0.3, 1)" }, { translate: "-24% 0", offset: 0.48, easing: "cubic-bezier(0.35, 0, 0.2, 1)" }, { translate: "0 0" }], timing),
      );
      sfxSwipe(1);
      settleEnergy = () => {
        settleEnergy = null;
        energyBehind = false;
        moving.forEach((item) => item.classList.remove("is-pulled"));
        layout();
        runs.forEach((a) => a.cancel());
        if (!ended) sfxFlip();
        resolve();
      };
      runs[0].finished.then(() => settleEnergy?.(), () => undefined);
    });

  // --- Úvod: karty vyjedou z roztrženého obalu, obal sjede dolů ----------------------------
  const intro = async () => {
    if (ctx.pack && fromPack) {
      // Obal o něco širší než karty, řez kousek nad horním okrajem karet (karty jsou uvnitř).
      const w = width();
      const hgt = height();
      const boxW = ((w / 0.82) * 0.62) / (PACK_HEIGHT * ctx.pack.ratio);
      const boxH = boxW / 0.62;
      const cutY = boxH * ((1 - PACK_HEIGHT) / 2 + CUT_V * PACK_HEIGHT);
      const wrap = h("div", {
        class: "pile__pack",
        style: `width: ${boxW}px; height: ${boxH}px; left: ${(w - boxW) / 2}px; top: ${0.06 * hgt - cutY}px`,
      });
      wrap.append(ctx.pack.el);
      pile.append(wrap);
      // Světlo z obalu přejde za karty (ve stejném místě nad trhlinou), ať jim nesvítí přes líc.
      if (light) {
        light.el.classList.add("pile__light--in-pile");
        Object.assign(light.el.style, {
          left: `${(w - boxW) / 2 - 0.45 * boxW}px`,
          width: `${1.9 * boxW}px`,
          height: `${1.1 * boxH}px`,
          top: `${0.06 * hgt - 0.825 * boxH}px`,
        });
        pile.prepend(light.el);
      }
      // Obal je teď jinde a větší než před roztržením: celý balík (obal i karty v něm)
      // přejede z původní polohy a velikosti, místo aby skočil.
      if (packFrom && packFrom.width > 0) {
        const to = ctx.pack.el.getBoundingClientRect();
        const origin = pile.getBoundingClientRect();
        const scale = packFrom.width / to.width;
        const tx = packFrom.left - origin.left - scale * (to.left - origin.left);
        const ty = packFrom.top - origin.top - scale * (to.top - origin.top);
        pile.animate(
          [
            { transform: `translate(${tx}px, ${ty}px) scale(${scale})`, transformOrigin: "0 0" },
            { transform: "none", transformOrigin: "0 0" },
          ],
          { duration: ZOOM_MS, easing: "cubic-bezier(0.5, 0, 0.2, 1)" },
        );
      }
      // spodek obrazovky počká, až obal odjede (jinak by zpod něj vykukoval)
      const below = [counter, hint, ctx.controls];
      hidden = below.map((el) => el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: "forwards" }));
      // `translate` (ne transform, ten má náklon balíku)
      const hold = LIGHT_HOLD[light?.tier ?? 0];
      const rise = stack.animate([{ translate: "0 0" }, { translate: "0 -31%" }], {
        duration: RISE_MS + hold,
        delay: RISE_DELAY,
        // ve světle vzácné karty vyjíždějí rovnoměrněji, ne že dojedou a čekají
        easing: hold ? "cubic-bezier(0.35, 0.6, 0.45, 1)" : "cubic-bezier(0.3, 0.9, 0.35, 1)",
        fill: "both",
      });
      await sleep(RISE_DELAY);
      if (!pile.isConnected) return;
      sfxDeal();
      await sleep(DROP_AT - RISE_DELAY + hold);
      if (!pile.isConnected) return;
      const dropped = ctx.pack.drop();
      light?.fade(420);
      // karty dosednou na místo, jakmile je obal pustí, s lehkým doznením
      const landed = stack.animate([{ translate: "0 -31%" }, { translate: "0 0" }], {
        duration: 520,
        delay: 70,
        easing: "cubic-bezier(0.35, 1.25, 0.5, 1)",
        fill: "backwards",
      });
      rise.cancel();
      await sleep(READY_AFTER_DROP);
      hidden.forEach((a) => a.cancel());
      below.forEach((el) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 120, easing: "ease-out", fill: "backwards" }));
      dropped.then(() => wrap.remove());
      if (energyBehind) await landed.finished;
    } else if (reduced) {
      light?.el.remove();
      stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
      sfxDeal();
    } else {
      sfxDeal();
      await sleep(energyBehind ? 800 : 520);
    }
    if (!pile.isConnected || ended) return;
    if (energyBehind) await moveEnergy();
    if (!pile.isConnected || ended) return;
    busy = false;
    reveal();
  };
  intro();
}

/** Podržená karta se zvětší z balíku do 3D prohlížeče (stejný obrázek, nic neblikne). */
function zoomToViewer(card: HTMLElement, pulled: PulledCard, reduced: boolean) {
  const from = card.getBoundingClientRect();
  openCardViewer(pulled.card, pulled.variant);
  const el = document.querySelector<HTMLElement>(".viewer .card3d");
  if (!el || reduced) return;
  // Jedna a tatáž karta: předloha na balíku zmizí a tahle nenabíhá z průhledna. Vymění se,
  // až je obrázek dekódovaný, jinak by karta na snímek problikla prázdná.
  el.style.animation = "none";
  el.style.opacity = "0";
  const swap = () => {
    if (!el.isConnected) return;
    el.style.opacity = "";
    card.style.visibility = "hidden";
    setTimeout(() => (card.style.visibility = ""), 460);
    const to = el.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width})` }, { transform: "none" }], {
      duration: 460,
      easing: EASE.out,
    });
  };
  const preview = el.querySelector<HTMLImageElement>(".card3d__preview");
  void Promise.race([preview?.decode(), sleep(150)]).then(swap, swap);
}

/** Odhozené karty god packu se vrátí ze stran do vějíře za poslední kartu. */
function fan(items: HTMLElement[], sides: number[], width: number) {
  const back = items.slice(0, -1);
  const last = items[items.length - 1];
  const halo = h("div", { class: "fx-halo fx-halo--god" });
  last.prepend(halo);
  halo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900 });
  last.animate([{ scale: "1" }, { scale: "1.03" }, { scale: "0.8", translate: "0 5%" }], { duration: 900, easing: "ease-in-out", fill: "forwards" });
  back.forEach((item, i) => {
    item.classList.remove("is-gone", "is-deep");
    item.classList.add("is-fan");
    item.querySelectorAll(".fx-halo, .fx-veil, .fx-sheen").forEach((el) => el.remove());
    item.style.transformOrigin = "50% 118%";
    // krajní karty vějíře jsou nejhlouběji, prostřední nejblíž
    const k = back.length > 1 ? (i / (back.length - 1)) * 2 - 1 : 0;
    const z = -30 - (back.length - i) * 5;
    item.style.zIndex = String(i);
    const pose = `translate3d(0, -4%, ${z}px) rotateZ(${(k * 40).toFixed(1)}deg) scale(0.74)`;
    item.style.transform = pose;
    item.animate(
      [
        { transform: `translate3d(${(sides[i] || -1) * width * 1.6}px, 10%, ${z}px) rotateZ(${(sides[i] || -1) * 60}deg) scale(0.74)`, opacity: 0 },
        { opacity: 1, offset: 0.35 },
        { transform: pose, opacity: 1 },
      ],
      { duration: 820, delay: 120 + i * 55, easing: EASE.out, fill: "backwards" },
    );
  });
}

/** Nápis GOD PACK nad vějířem karet, s nejsilnější fanfárou a vibrací. */
function godBanner(stage: HTMLElement, reduced: boolean) {
  const banner = h("div", { class: "god-banner", role: "status" }, "GOD PACK!");
  stage.querySelector(".pile")!.append(banner);
  sfxGodPack();
  const away = reduced ? "none" : "translateY(-14px)";
  banner
    .animate(
      [
        { opacity: 0, transform: reduced ? "none" : "translateY(26px) scale(0.86)", easing: EASE.out },
        { opacity: 1, transform: "none", offset: 0.2 },
        { opacity: 1, transform: "none", offset: 0.86, easing: "ease-in" },
        { opacity: 0, transform: away },
      ],
      { duration: 3200, fill: "both" },
    )
    .finished.then(() => banner.remove(), () => undefined);
}
