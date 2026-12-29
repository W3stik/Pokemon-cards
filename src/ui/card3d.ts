// 3D model karty s prohlížečem: líc s holo efektem, oficiální rub a tenká hrana.
// Kartou jde otáčet tažením do všech stran (i na rub), po švihu se dotočí a usadí se na
// nejbližší straně; lesk se mění podle natočení vůči „světlu“. Líc a hranu kreslí WebGL
// (foil/stage.ts), prvky pod plátnem jsou rub a záloha, když WebGL chybí.
import { t } from "../i18n";
import type { Card, Variant } from "../types";
import { h, prefersReducedMotion } from "./dom";
import { drawFoil } from "./foil/stage";
import { askForMotion } from "./gyro";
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
/** Úvodní pohupování (ms): ukáže, že je karta 3D, a pak se uklidní, ať se pořád nekreslí. */
const SWAY = 9000;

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
    // velký se nestáhl: malý zůstane, dokud se to nepovede (cardEl to zkouší znovu)
    img.decode().then(ready, () => (img.complete && img.naturalWidth ? ready() : img.addEventListener("load", ready, { once: true })));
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
  /** Karta už byla na stránce (gyroskop se odhlásí, až když z ní zmizí). */
  let shown = false;
  let dragging = false;
  let touched = false;
  let target: { rx: number; ry: number } | null = null;
  let last = { x: 0, y: 0, t: 0 };
  let releasedAt = 0;
  let before = performance.now();
  /** Běží smyčka? V klidu stojí, probudí ji prst, tlačítko nebo náklon telefonu. */
  let running = false;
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

  // chybějící karta je jen matný obrys, fólii nemá
  const foil = opts.missing ? null : drawFoil(el, card, variant, { body: true, after: body });

  const render = () => {
    const x = rx + gx;
    const y = ry + gy;
    foil?.pose(x, y);
    body.style.transform = `perspective(var(--eye)) rotateX(${x}deg) rotateY(${y}deg)`;
    // Světlo je „nad divákem“: odlesk putuje proti směru natočení.
    const ly = Math.sin((y * Math.PI) / 180);
    const lx = Math.sin((x * Math.PI) / 180);
    const mx = 50 - ly * 60;
    const my = 50 + lx * 60;
    // schované vrstvy pod kreslenou kartou by se přepočítávaly zbytečně
    if (!el.classList.contains("is-foil")) {
      front.style.setProperty("--mx", `${mx}%`);
      front.style.setProperty("--my", `${my}%`);
      front.style.setProperty("--pos", `${mx}% ${my}%`);
      front.style.setProperty("--o", String(clamp(Math.hypot(lx, ly) * 2.2, 0.15, 1)));
    }
    // Stejné světlo klouže i po rubu, ten je v prostoru otočený zády.
    el.style.setProperty("--back-light", `${50 + ly * 90}% ${my - 32}%`);
    // Stín pod kartou se při náklonu zužuje a ke spodní hraně, která jde k divákovi, sílí.
    el.style.setProperty("--shadow-scale", String(0.3 + 0.7 * Math.abs(Math.cos((y * Math.PI) / 180))));
    el.style.setProperty("--shadow-tilt", String(clamp(1 - Math.abs(lx) * 0.6, 0.4, 1)));
  };

  const tick = (now: number) => {
    if (!el.isConnected) {
      // Prohlížeč byl zavřen: smyčka končí, gyroskop se odhlásí sám.
      running = false;
      foil?.release();
      return;
    }
    const dt = Math.min(48, now - before);
    before = now;
    gx += (gyro.x - gx) * follow(dt, 120);
    gy += (gyro.y - gy) * follow(dt, 120);
    let still = Math.abs(gyro.x - gx) < 0.02 && Math.abs(gyro.y - gy) < 0.02;
    if (!dragging) {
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
        if (Math.hypot(target.rx - rx, target.ry - ry) < 0.03 && Math.hypot(vx, vy) < 0.3) {
          ({ rx, ry } = target);
          vx = vy = 0;
        } else still = false;
      } else if (!touched && !calm) {
        // Než na kartu sáhneš, lehce se pohupuje, aby bylo vidět, že je 3D.
        const t = now - started;
        const amp = Math.min(1, Math.max(0, (SWAY - t) / 2500));
        ry = Math.sin((t / 1000) * 0.8) * 22 * amp;
        rx = Math.sin((t / 1000) * 0.6) * 6 * amp;
        if (amp > 0) still = false;
      } else if (touched) still = false;
    }
    render();
    running = !still || dragging;
    if (running) requestAnimationFrame(tick);
  };
  const wake = () => {
    if (running) return;
    running = true;
    before = performance.now();
    requestAnimationFrame(tick);
  };

  el.addEventListener("pointerdown", (e) => {
    dragging = true;
    touched = true;
    target = null;
    vx = vy = 0;
    last = { x: e.clientX, y: e.clientY, t: performance.now() };
    el.setPointerCapture(e.pointerId);
    el.classList.add("is-dragging");
    wake();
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
  // iPhone chce o náklon požádat z klepnutí
  if (!calm) el.addEventListener("click", askForMotion);

  function onOrientation(e: DeviceOrientationEvent) {
    if (!el.isConnected) {
      if (shown) window.removeEventListener("deviceorientation", onOrientation);
      return;
    }
    shown = true;
    if (e.beta === null || e.gamma === null) return;
    gyro = { x: clamp(e.beta - 40, -30, 30) * -0.3, y: clamp(e.gamma, -30, 30) * 0.35 };
    // drobné chvění ruky kvůli úspoře nepřekresluje
    if (Math.abs(gyro.x - gx) > 0.15 || Math.abs(gyro.y - gy) > 0.15) wake();
  }
  if (!calm) window.addEventListener("deviceorientation", onOrientation);

  const turnTo = (to: number) => {
    target = { rx: 0, ry: to };
    wake();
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
  wake();
  return { el, flip, reset };
}
