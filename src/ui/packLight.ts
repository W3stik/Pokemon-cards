// Světlo z trhliny balíčku. Při trhání prstem prosvítá jen odtrženou částí v barvě sady,
// po roztržení se rozhoří a u vzácné karty přejde do barvy její rarity (prozradí, že něco
// přijde, ne co). Leží za obalem (v jeho 3D prvku za plátnem), při vyjíždění karet za nimi.
import type { PulledCard } from "../types";
import { rarityInfo } from "../odds";
import { h, prefersReducedMotion } from "./dom";
import { EASE } from "./motion";
import { glow, palette, type Tier, tierOf } from "./reveal";

export interface PackLight {
  el: HTMLElement;
  /** Úroveň nejvzácnější karty v balíčku (0 = žádná, zatím neroztrženo). */
  tier: Tier;
  /** Trhlina prstem: `cut` 0–1 šířky obalu, `dir` 1 = zleva doprava. */
  progress(cut: number, dir: number): void;
  /** Balíček je roztržený: světlo se rozhoří naplno. */
  burst(cards: PulledCard[]): void;
  /** Zhasne a zmizí. */
  fade(ms: number): void;
}

/** Tři měkké vrstvy: rozlitá kaluž světla u řezu, široká záře nad ním a sloup uprostřed. */
const layer = (color: string, core: string, edge = color) =>
  h("i", {
    style: `background: ${glow(core, 0.95, "ellipse 17% 60% at 50% 75%")}, ${glow(color, 0.6, "ellipse 30% 46% at 50% 69%")}, ${glow(edge, 0.6, "ellipse 49% 25% at 50% 75%")}`,
  });

export function createPackLight(host: HTMLElement): PackLight {
  const base = layer("var(--tint)", "color-mix(in srgb, var(--tint) 45%, white)");
  const el = h("div", { class: "pile__light", style: "opacity: 0" }, base);
  host.prepend(el);
  const light: PackLight = {
    el,
    tier: 0,
    progress(cut, dir) {
      if (prefersReducedMotion()) return;
      // střed odtržené části (obal zabírá zhruba 0,745 šířky prvku, světlo je 1,9× širší)
      const mid = ((cut - 1) / 2) * dir * (0.745 / 1.9) * 100;
      el.style.opacity = String(Math.min(0.8, cut * 1.5));
      el.style.transform = `translateX(${mid.toFixed(2)}%) scale(${(0.22 + cut * 0.6).toFixed(3)}, ${(0.16 + cut * 0.42).toFixed(3)})`;
    },
    burst(cards) {
      const best = cards.map((c) => rarityInfo(c.card.rarity)).reduce((a, b) => (b.rank > a.rank ? b : a));
      light.tier = best.hit ? tierOf(best.rank) : 0;
      if (prefersReducedMotion()) return;
      const strength = [0.6, 0.75, 0.9, 1, 1][light.tier];
      const height = [0.72, 0.82, 0.95, 1.08, 1.2][light.tier];
      const { opacity, transform } = getComputedStyle(el);
      const from = transform === "none" || Number(opacity) === 0 ? "scale(0.5, 0.12)" : transform;
      el.style.opacity = String(strength);
      el.style.transform = `scale(1, ${height})`;
      el.animate(
        [
          { opacity, transform: from },
          { opacity: Math.min(1, strength * 1.15), transform: `scale(1.06, ${height * 1.12})`, offset: 0.4 },
          { opacity: strength, transform: `scale(1, ${height})` },
        ],
        { duration: 620, easing: EASE.out },
      );
      if (light.tier === 0) return;
      // barva sady přejde do barvy rarity
      const [c, edge] = palette(best.color);
      const rare = layer(c, `color-mix(in srgb, ${c} 45%, white)`, edge);
      el.append(rare);
      rare.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, delay: 90, easing: "ease-in", fill: "both" });
      base.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, delay: 90, easing: "ease-out", fill: "both" });
      // u SIR a vzácnějších světlo dýchá
      if (light.tier >= 3)
        rare.animate([{ transform: "none" }, { transform: "scale(1.12, 1.16)" }], {
          duration: 560,
          easing: "ease-in-out",
          direction: "alternate",
          iterations: Infinity,
        });
    },
    fade(ms) {
      el.animate([{ opacity: 0 }], { duration: ms, easing: "ease-out", fill: "forwards" }).finished.then(
        () => el.remove(),
        () => el.remove(),
      );
    },
  };
  return light;
}
