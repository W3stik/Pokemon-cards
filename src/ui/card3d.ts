// 3D model karty s prohlížečem: líc s holo efektem, oficiální rub a tenká hrana.
// Kartou jde otáčet tažením do všech stran (i na rub), po švihu se dotočí a usadí se na
// nejbližší straně; lesk se mění podle natočení vůči „světlu“.
import { t } from "../i18n";
import type { Card, Variant } from "../types";
import { h, prefersReducedMotion } from "./dom";
import { cardBack, cardEl } from "./holo";
import { follow } from "./motion";

export interface Card3dViewer {
  el: HTMLElement;
  /** Otočí kartu o 180° (líc ↔ rub). */
  flip(): void;
  /** Vrátí kartu do výchozího pohledu. */
  reset(): void;
}

/** Pružina, která kartu usadí: vlastní frekvence (rad/s) a tlumení (pod 1 = malý překmit). */
const SETTLE = { omega: 6.2, damping: 0.8 };
/** Nejvyšší rychlost po švihu (stupně/s), asi dvě otáčky. */
const MAX_SPIN = 1500;
/** Jak dlouho zůstane pomalu puštěná karta natočená, než se narovná. */
const SETTLE_AFTER = 900;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function card3dViewer(card: Card, variant: Variant, opts: { missing?: boolean } = {}): Card3dViewer {
  const front = cardEl(card, variant, { large: true, missing: opts.missing });
  // než se stáhne velký obrázek, je na kartě ten malý (už stažený z balíku nebo alba)
  const img = front.querySelector<HTMLImageElement>(".pcard__img");
  if (img) {
    const small = img.cloneNode() as HTMLImageElement;
    small.decoding = "sync";
    small.src = card.img;
    small.alt = "";
    small.classList.add("card3d__preview");
    img.before(small);
    // velký se pod náhledem vykreslí a náhled se z něj rychle rozplyne
    const ready = () =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const fade = small.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" });
          fade.onfinish = () => small.remove();
        }),
      );
    img.decode().then(ready, ready);
  }
  const edge = (side: string) => h("div", { class: `card3d__edge card3d__edge--${side}` });
  const body = h(
    "div",
    { class: "card3d__body" },
    h("div", { class: "card3d__face card3d__face--front" }, front),
    h("div", { class: "card3d__face card3d__face--back" }, cardBack()),
    edge("top"),
    edge("bottom"),
    edge("left"),
    edge("right"),
  );
  const el = h("div", { class: "card3d", role: "img", "aria-label": t.card.preview3d(card.name) }, body, h("div", { class: "card3d__shadow" }));

  // Natočení karty (stupně) a rychlost (stupně/s).
  let rx = 0;
  let ry = 0;
  let vx = 0;
  let vy = 0;
  // Jemný pohyb podle náklonu telefonu se přičítá k natočení.
  let gx = 0;
  let gy = 0;
  let gyro = { x: 0, y: 0 };
  let dragging = false;
  let touched = false;
  let target: { rx: number; ry: number } | null = null;
  let last = { x: 0, y: 0, t: 0 };
  let releasedAt = 0;
  let before = performance.now();
  let frame = 0;
  const started = performance.now();
  const calm = prefersReducedMotion();

  /** Usadí kartu na straně, na kterou ji donese její rychlost. */
  const settle = () => {
    const to = { rx: 0, ry: Math.round((ry + vy * 0.27) / 180) * 180 };
    if (calm) {
      ({ rx, ry } = to);
      vx = vy = 0;
    }
    target = to;
  };

  const render = () => {
    const x = rx + gx;
    const y = ry + gy;
    body.style.transform = `rotateX(${x}deg) rotateY(${y}deg)`;
    // Světlo je „nad divákem“: odlesk putuje proti směru natočení.
    const ly = Math.sin((y * Math.PI) / 180);
    const lx = Math.sin((x * Math.PI) / 180);
    const mx = 50 - ly * 60;
    const my = 50 + lx * 60;
    front.style.setProperty("--mx", `${mx}%`);
    front.style.setProperty("--my", `${my}%`);
    front.style.setProperty("--pos", `${mx}% ${my}%`);
    front.style.setProperty("--o", String(clamp(Math.hypot(lx, ly) * 2.2, 0.15, 1)));
    // Stín pod kartou se při náklonu zužuje.
    el.style.setProperty("--shadow-scale", String(0.55 + 0.45 * Math.abs(Math.cos((y * Math.PI) / 180))));
  };

  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (!el.isConnected) {
      // Prohlížeč byl zavřen: ukončíme smyčku i poslech gyroskopu.
      cancelAnimationFrame(frame);
      window.removeEventListener("deviceorientation", onOrientation);
      return;
    }
    const dt = Math.min(48, now - before);
    before = now;
    gx += (gyro.x - gx) * follow(dt, 120);
    gy += (gyro.y - gy) * follow(dt, 120);
    if (dragging) return;
    // pomalu puštěná karta chvíli počká natočená, pak se sama narovná
    if (!target && touched && now - releasedAt > SETTLE_AFTER) settle();
    if (target) {
      // po krocích 4 ms, ať je pružina stejná i při pomalém vykreslování
      for (let left = dt; left > 0; left -= 4) {
        const s = Math.min(4, left) / 1000;
        vx += ((target.rx - rx) * SETTLE.omega ** 2 - 2 * SETTLE.damping * SETTLE.omega * vx) * s;
        vy += ((target.ry - ry) * SETTLE.omega ** 2 - 2 * SETTLE.damping * SETTLE.omega * vy) * s;
        rx += vx * s;
        ry += vy * s;
      }
    } else if (!touched && !calm) {
      // Než na kartu sáhneš, lehce se pohupuje, aby bylo vidět, že je 3D.
      const t = (now - started) / 1000;
      ry = Math.sin(t * 0.8) * 22;
      rx = Math.sin(t * 0.6) * 6;
    }
    render();
  };

  el.addEventListener("pointerdown", (e) => {
    dragging = true;
    touched = true;
    target = null;
    vx = vy = 0;
    last = { x: e.clientX, y: e.clientY, t: performance.now() };
    el.setPointerCapture(e.pointerId);
    el.classList.add("is-dragging");
  });
  el.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const now = performance.now();
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    ry += dx * 0.55;
    rx = clamp(rx - dy * 0.45, -75, 75);
    // rychlost se vyhladí přes několik událostí, jednotlivé jsou na telefonech rozházené
    const dt = Math.max(1, now - last.t);
    const k = follow(dt, 24);
    vy += (((dx * 0.55) / dt) * 1000 - vy) * k;
    vx += (((-dy * 0.45) / dt) * 1000 - vx) * k;
    last = { x: e.clientX, y: e.clientY, t: now };
    render();
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove("is-dragging");
    releasedAt = performance.now();
    // Švih nechá kartu dotočit a usadit, pomalé puštění ji zastaví tak, jak je.
    if (calm || releasedAt - last.t > 80 || Math.hypot(vx, vy) < 90) vx = vy = 0;
    else {
      vy = clamp(vy, -MAX_SPIN, MAX_SPIN);
      settle();
    }
  };
  el.addEventListener("pointerup", release);
  el.addEventListener("pointercancel", release);
  el.addEventListener("dblclick", () => flip());

  function onOrientation(e: DeviceOrientationEvent) {
    if (e.beta === null || e.gamma === null) return;
    gyro = { x: clamp(e.beta - 40, -30, 30) * -0.3, y: clamp(e.gamma, -30, 30) * 0.35 };
  }
  if (!calm) window.addEventListener("deviceorientation", onOrientation);

  const turnTo = (to: number) => {
    target = { rx: 0, ry: to };
    if (!calm) return;
    rx = vx = vy = 0;
    ry = to;
  };
  const flip = () => {
    touched = true;
    // Z právě viditelné strany se otočí o půl otáčky na tu druhou.
    turnTo((Math.round((target?.ry ?? ry) / 180) + 1) * 180);
  };
  const reset = () => {
    touched = true;
    turnTo(Math.round(ry / 360) * 360);
  };

  render();
  frame = requestAnimationFrame(tick);
  return { el, flip, reset };
}
