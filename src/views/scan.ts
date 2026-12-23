// Skener skutečných karet (#/scan): kamera přes celou obrazovku, karta se zarovná do
// rámečku a snímky se průběžně rozpoznávají (src/scan/match.ts). Kartu poznanou s jistotou
// ve dvou snímcích po sobě přidá sám do Mých karet; dotisky se stejným obrázkem a nejisté
// karty nabídne k výběru. Stejná karta v záběru se nepřidá dvakrát (další kus přes „+1“).
import { t } from "../i18n";
import { variantPrice } from "../prices";
import { cardInfo } from "../scan/cardInfo";
import { loadScanDb, type ScanCard, type ScanIndex } from "../scan/db";
import { type CardDb, identify, judge } from "../scan/match";
import type { Placement } from "../scan/verify";
import { addReal, realCounts } from "../store";
import type { Variant } from "../types";
import { h } from "../ui/dom";
import { icon } from "../ui/icons";
import { num, segment } from "../ui/kit";
import { sfxAdded, unlockAudio } from "../ui/sfx";
import { onePrice, shortNumber } from "./real/format";
import { realArt } from "./real/tile";

// Snímek pro rozpoznání: výřez z kamery kolem rámečku, rámeček uprostřed.
const FRAME_W = 480;
const FRAME_H = 660;
const GUIDE_W = 360;
const GUIDE_H = 503;
const GUIDE: Placement = [FRAME_W / 2, FRAME_H / 2, GUIDE_W, 0, 0, GUIDE_H];

// Kdy je v záběru karta a kdy je jistá, rozhoduje judge() v src/scan/match.ts (RULES).
/** Karty stejného jména takhle blízko nejlepší jsou dotisky se stejným obrázkem. */
const TWIN = 0.06;
/** Kolik snímků po sobě musí vyjít stejně. */
const CONFIRM = 2;
/** Po kolika nejistých snímcích se nabídne výběr. */
const UNSURE_FRAMES = 8;

type ScanVariant = Extract<Variant, "normal" | "reverse">;

interface Added {
  card: ScanCard;
  variant: ScanVariant;
  undone: boolean;
}

/** Proč skener neběží; texty `t.scan.<důvod>` a `t.scan.<důvod>Help`. */
type Problem = "noCamera" | "denied" | "busy" | "dbError";

const MANUAL = "#/cards/add:scan";

export function renderScan(root: HTMLElement) {
  const video = h("video", { class: "scan__video", playsinline: true, muted: true, autoplay: true });
  const guide = h("div", { class: "scan__guide" });
  const status = h("p", { class: "scan__status", role: "status" });
  // důležitější hláška chvíli zůstane, průběžné stavy ji nepřepíšou
  let holdUntil = 0;
  const say = (text: string, holdMs = 0) => {
    if (!holdMs && Date.now() < holdUntil) return;
    holdUntil = holdMs ? Date.now() + holdMs : 0;
    status.textContent = text;
  };
  const tray = h("div", { class: "scan__tray" });
  const chooser = h("div", { class: "scan__chooser", hidden: true });
  const help = h("div", { class: "scan__help", hidden: true });
  let variant: ScanVariant = "normal";
  const torchBtn = h("button", { class: "btn btn--icon", type: "button", hidden: true, "aria-label": t.scan.torch, "aria-pressed": "false" }, icon("torch"));
  const line = h("div", { class: "scan__line" }, status, h("a", { class: "btn", href: MANUAL }, t.realSets.addByHand));
  const screen = h(
    "div",
    { class: "scan" },
    video,
    guide,
    h(
      "div",
      { class: "scan__top" },
      h("a", { class: "btn btn--icon", href: "#/cards", "aria-label": t.common.close }, icon("close")),
      segment<ScanVariant>(
        t.cards.print,
        [
          { value: "normal", label: t.scan.normal },
          { value: "reverse", label: t.scan.reverse },
        ],
        variant,
        (next) => (variant = next),
      ),
      torchBtn,
    ),
    help,
    h("div", { class: "scan__dock" }, line, chooser, tray),
  );
  root.append(screen);
  // karta se přidá sama, bez klepnutí: zvuk se odemkne otevřením skeneru, jinak prvním dotykem
  unlockAudio();
  screen.addEventListener("pointerdown", unlockAudio);

  let stream: MediaStream | null = null;
  let stopped = false;
  const stop = () => {
    stopped = true;
    stream?.getTracks().forEach((track) => track.stop());
    window.removeEventListener("hashchange", stop);
  };
  window.addEventListener("hashchange", stop);

  // --- přidané karty ---------------------------------------------------------
  let last: Added | null = null;
  const renderTray = () => {
    if (!last || last.undone) {
      tray.replaceChildren();
      return;
    }
    const { card, variant: v } = last;
    const entry = last;
    const price = h("b", null, "…");
    cardInfo(card.id).then((info) => (price.textContent = onePrice(variantPrice(info?.price, v)) || t.cards.noPrice));
    const count = realCounts(card.id)[v] ?? 0;
    tray.replaceChildren(
      realArt(card, v),
      h(
        "div",
        { class: "scan__info" },
        h("h2", { class: "t-name" }, card.name),
        h("p", { class: "t-note" }, num(shortNumber(card.number)), h("span", null, v === "reverse" ? `${card.setName}, ${t.scan.reverse}` : card.setName)),
        h("p", null, price, h("span", { class: "t-note" }, t.scan.count(count))),
      ),
      h(
        "button",
        {
          class: "btn",
          type: "button",
          "aria-label": `${t.cards.more}, ${card.name}`,
          onclick: () => {
            addReal(card.id, v);
            renderTray();
          },
        },
        "+1",
      ),
      h(
        "button",
        {
          class: "btn",
          type: "button",
          onclick: () => {
            addReal(card.id, v, -1);
            if ((realCounts(card.id)[v] ?? 0) === 0) entry.undone = true;
            renderTray();
          },
        },
        t.scan.undo,
      ),
    );
  };

  const add = (card: ScanCard) => {
    const entry: Added = { card, variant, undone: false };
    addReal(card.id, entry.variant);
    last = entry;
    navigator.vibrate?.(30);
    sfxAdded();
    guide.classList.add("is-added");
    setTimeout(() => guide.classList.remove("is-added"), 500);
    renderTray();
    // karta, která jako reverse holo nevyšla, se přepíše na normální
    if (entry.variant === "reverse")
      cardInfo(card.id).then((info) => {
        if (info?.reverse !== false || entry.undone || (realCounts(card.id).reverse ?? 0) === 0) return;
        addReal(card.id, "reverse", -1);
        addReal(card.id, "normal");
        entry.variant = "normal";
        say(t.scan.noReverse, 4000);
        if (last === entry) renderTray();
      });
  };

  // --- výběr z kandidátů -----------------------------------------------------
  let choosing = false;
  const choose = (title: string, cards: ScanCard[], done: () => void) => {
    choosing = true;
    const close = (card?: ScanCard) => {
      choosing = false;
      chooser.hidden = true;
      line.hidden = tray.hidden = false;
      chooser.replaceChildren();
      if (card) add(card);
      done();
    };
    chooser.replaceChildren(
      h("h2", { class: "t-name" }, title),
      h(
        "div",
        { class: "scan__options" },
        ...cards.map((card) =>
          h(
            "button",
            { class: "scan__option", type: "button", onclick: () => close(card) },
            realArt(card),
            h("span", { class: "t-name" }, card.name),
            h("span", { class: "t-note" }, `${shortNumber(card.number)}, ${card.setName}`),
          ),
        ),
      ),
      h("div", { class: "scan__none" }, h("button", { class: "btn", type: "button", onclick: () => close() }, t.scan.none), h("a", { class: "btn", href: MANUAL }, t.realSets.addByHand)),
    );
    // výběr potřebuje celou spodní plochu, hláška a poslední karta by jen překážely
    line.hidden = tray.hidden = true;
    chooser.hidden = false;
  };

  // --- rozpoznávání ----------------------------------------------------------
  const canvas = document.createElement("canvas");
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  /** Výřez z kamery kolem rámečku na obrazovce (video je roztažené přes obrazovku a oříznuté). */
  const grab = () => {
    const v = video.getBoundingClientRect();
    const g = guide.getBoundingClientRect();
    const scale = Math.max(v.width / video.videoWidth, v.height / video.videoHeight);
    const cx = (g.left + g.width / 2 - (v.left + v.width / 2)) / scale + video.videoWidth / 2;
    const cy = (g.top + g.height / 2 - (v.top + v.height / 2)) / scale + video.videoHeight / 2;
    const w = ((g.width / scale) * FRAME_W) / GUIDE_W;
    const hgt = ((g.height / scale) * FRAME_H) / GUIDE_H;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, FRAME_W, FRAME_H);
    ctx.drawImage(video, cx - w / 2, cy - hgt / 2, w, hgt, 0, 0, FRAME_W, FRAME_H);
    return ctx.getImageData(0, 0, FRAME_W, FRAME_H);
  };

  let streakIndex = -1;
  let streak = 0;
  let emptyFrames = 0;
  let unsureFrames = 0;
  /** Karty, které jsou v záběru vyřízené (přidané nebo odmítnuté), dokud kartu hráč nevymění. */
  let handled = new Set<number>();

  const step = (index: ScanIndex, db: CardDb) => {
    const found = identify({ rgba: grab().data, w: FRAME_W, h: FRAME_H }, GUIDE, db);
    const { candidates } = found;
    const best = candidates[0];
    const card = index.cards[best.index];
    // stůl, ruka nebo rozmazaný záběr nesmí projít jako karta (judge hlídá shodu, tvar i ostrost)
    const verdict = judge(found, GUIDE, (i, j) => index.cards[i].name === index.cards[j].name);
    const sure = verdict === "sure";
    guide.classList.toggle("is-sure", sure);

    if (verdict === "none") {
      // karta zmizela ze záběru: další je nová
      if (++emptyFrames >= 3) handled = new Set();
      streak = 0;
      unsureFrames = 0;
      say(t.scan.aim);
      return;
    }
    emptyFrames = 0;
    if (handled.has(best.index)) {
      say(t.scan.next);
      return;
    }
    if (!sure) {
      streak = 0;
      say(t.scan.aim);
      if (++unsureFrames >= UNSURE_FRAMES) {
        unsureFrames = 0;
        const options = candidates.slice(0, 4);
        choose(
          t.scan.unsure,
          options.map((c) => index.cards[c.index]),
          () => (handled = new Set(options.map((c) => c.index))),
        );
      }
      return;
    }
    unsureFrames = 0;
    streak = best.index === streakIndex ? streak + 1 : 1;
    streakIndex = best.index;
    if (streak < CONFIRM) return;
    streak = 0;
    const twins = candidates.filter((c) => index.cards[c.index].name === card.name && c.score >= best.score - TWIN);
    handled = new Set(twins.map((c) => c.index));
    if (twins.length > 1)
      choose(
        t.scan.which,
        twins.map((c) => index.cards[c.index]),
        () => {},
      );
    else add(card);
    say(t.scan.next);
  };

  /** Místo černé obrazovky: co se stalo, co s tím a jak přidat karty bez kamery. */
  const fail = (problem: Problem) => {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    torchBtn.hidden = true;
    screen.classList.add("scan--error");
    const retry = h(
      "button",
      {
        class: "btn",
        type: "button",
        onclick: () => {
          screen.classList.remove("scan--error");
          help.hidden = true;
          void run();
        },
      },
      t.app.retry,
    );
    const manual = h("a", { class: "btn", href: MANUAL }, t.realSets.addByHand);
    // hlavní je to, co z téhle situace opravdu vede dál
    (problem === "noCamera" ? manual : retry).classList.add("btn--primary");
    help.replaceChildren(
      h("div", { class: "scan__frame", "aria-hidden": "true" }, h("span", { class: "slot" })),
      h("div", { role: "alert" }, h("h1", null, t.scan[problem]), h("p", null, t.scan[`${problem}Help`])),
      h("div", { class: "scan__actions" }, ...(problem === "noCamera" ? [manual, retry] : [retry, manual])),
    );
    help.hidden = false;
  };

  const run = async () => {
    say(t.scan.loading(0));
    const dbLoad = loadScanDb((done) => {
      if (!stopped && done < 1 && !screen.classList.contains("scan--error")) say(t.scan.loading(Math.round(done * 100)));
    });
    dbLoad.catch(() => undefined);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("no camera", "NotFoundError");
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (!stopped) fail(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotReadableError" || name === "AbortError" ? "busy" : "noCamera");
      return;
    }
    if (stopped) return stop();
    video.srcObject = stream;
    await video.play().catch(() => undefined);

    // světlo telefonu, kde ho prohlížeč umí ovládat
    const track = stream.getVideoTracks()[0];
    const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
    if (caps.torch) {
      let on = false;
      torchBtn.hidden = false;
      torchBtn.setAttribute("aria-pressed", "false");
      torchBtn.onclick = () => {
        on = !on;
        track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).catch(() => undefined);
        torchBtn.setAttribute("aria-pressed", String(on));
      };
    }

    let loaded: { index: ScanIndex; db: CardDb };
    try {
      loaded = await dbLoad;
    } catch {
      if (!stopped) fail("dbError");
      return;
    }
    say(t.scan.aim);
    while (!stopped && screen.isConnected) {
      if (!choosing && !document.hidden && video.readyState >= 2 && video.videoWidth) step(loaded.index, loaded.db);
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    stop();
  };
  run();
}
