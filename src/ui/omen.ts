// Znamení na regálu: balíček se vzácnou kartou se občas sám ozve, jako by karta chtěla ven.
// Síla je `hintLevel`: 2 (Special Illustration Rare) se zavrtí, zlatě zaleskne a vylétne pár
// jisker, 3 (zlaté karty a vzácnější) se přikrčí, vyskočí, duhově se zaleskne a vylétnou hvězdy.
// Úroveň 1 (Illustration / Ultra Rare) mlčí: je skoro v každém pátém balíčku.
import { h, prefersReducedMotion } from "./dom";

/** Jak dlouho znamení trvá (ms), za jak dlouho se vrací (s) a kolik hvězd vyletí. */
const LEVELS = [
  { ms: 0, every: [0, 0], stars: 0 },
  { ms: 0, every: [0, 0], stars: 0 },
  { ms: 1100, every: [5, 7], stars: 4 },
  { ms: 1500, every: [3.5, 5], stars: 11 },
] as const;

const GOLD = ["#ffd84a", "#fff3c4", "#ffb52e"];
const RAINBOW = ["#ff7ad9", "#ffd84a", "#7ee0b5", "#55c1f2", "#c48af0", "#ffffff"];

export interface Omen {
  el: HTMLElement;
  /** 0 = balíček mlčí. */
  level: number;
  /** Přehraje znamení. Zavolej, až minulé doběhne (`busy`). */
  react(): void;
  /** Kolik ms ještě poběží minulé znamení. */
  busy(): number;
  /** Za jak dlouho se má balíček ozvat příště (ms). */
  pause(): number;
}

/** Doznívající zavrtění od `from` do `to` (0–1 délky animace). */
const rattle = (from: number, to: number, angle: number, turns: number): Keyframe[] =>
  Array.from({ length: turns + 1 }, (_, i) => ({
    offset: from + ((to - from) * i) / turns,
    rotate: `${i === 0 || i === turns ? 0 : (i % 2 ? 1 : -1) * angle * (1 - (0.7 * i) / turns)}deg`,
  }));

const MOVES: Keyframe[][] = [
  [],
  [],
  [...rattle(0, 0.42, 6, 6), ...rattle(0.5, 1, 8, 8)],
  rattle(0.2, 0.62, 9, 9),
];
/** Skok legendárního balíčku: přikrčení, let, dopad. */
const JUMP: Keyframe[] = [
  { offset: 0, translate: "0 0", scale: "1 1", easing: "ease-out" },
  { offset: 0.16, translate: "0 0", scale: "1.07 0.9", easing: "cubic-bezier(0.2, 0.8, 0.4, 1)" },
  { offset: 0.38, translate: "0 -17%", scale: "1.04 1.08", easing: "ease-in-out" },
  { offset: 0.5, translate: "0 -15%", scale: "1.06 1.06", easing: "ease-in" },
  { offset: 0.68, translate: "0 0", scale: "1.08 0.92", easing: "ease-out" },
  { offset: 0.82, translate: "0 -2.5%", scale: "0.98 1.03", easing: "ease-in-out" },
  { offset: 1, translate: "0 0", scale: "1 1" },
];

/** Kdy v průběhu znamení přejede lesk (podíl délky); model ho pouští ve stejnou chvíli. */
export const GLINT_AT = [0, 0, 0.35, 0.24];
export const omenMs = (level: number) => LEVELS[level].ms;

export function omen(hint: number, thumb: HTMLElement, ...content: Node[]): Omen {
  const level = LEVELS[hint].ms ? hint : 0;
  const { ms, every, stars } = LEVELS[level];
  const el = h("div", { class: "omen" }, ...content);
  const sheen = h("div", { class: `omen__sheen omen__sheen--${level}` });
  if (level) thumb.append(sheen);
  let until = 0;

  const star = (i: number) => {
    const colors = level === 3 ? RAINBOW : GOLD;
    // vějíř nahoru z horního okraje obalu, každá hvězda trochu jinam
    const side = (i + 0.5) / stars - 0.5 + (Math.random() - 0.5) * 0.12;
    const w = el.clientWidth;
    const x = side * w * (level === 3 ? 1.9 : 1.3);
    const y = -w * (level === 3 ? 0.62 : 0.4) * (1 - Math.abs(side)) * (0.75 + Math.random() * 0.5);
    const dot = h("i", {
      class: "omen__star",
      style: `left: ${50 + side * 70}%; --size: ${(0.13 + Math.random() * 0.1).toFixed(2)}; background: ${colors[i % colors.length]}`,
    });
    el.prepend(dot);
    dot
      .animate(
        [
          { translate: "0 0", scale: 0.3, rotate: "0deg", opacity: 1, easing: "cubic-bezier(0.1, 0.7, 0.4, 1)" },
          { offset: 0.55, translate: `${x * 0.85}px ${y}px`, scale: 1, rotate: "60deg", opacity: 1, easing: "ease-in" },
          { translate: `${x}px ${y * 0.55}px`, scale: 0, rotate: "120deg", opacity: 1 },
        ],
        { duration: 620 + Math.random() * 260, delay: ms * GLINT_AT[level] + Math.random() * 90, fill: "backwards" },
      )
      .finished.then(() => dot.remove(), () => dot.remove());
  };

  return {
    el,
    level,
    pause: () => (every[0] + Math.random() * (every[1] - every[0])) * 1000,
    busy: () => Math.max(0, until - performance.now()),
    react: () => {
      if (!level) return;
      until = performance.now() + ms;
      if (prefersReducedMotion()) {
        // bez pohybu: obal se jen na chvíli zaleskne
        sheen.animate([{ opacity: 0, translate: "85% 0" }, { opacity: 1, translate: "85% 0" }, { opacity: 0, translate: "85% 0" }], ms);
        return;
      }
      el.animate(MOVES[level], { duration: ms, easing: "ease-in-out" });
      if (level === 3) el.animate(JUMP, ms);
      // těsně zpoza levého okraje těsně za pravý (duhový pás je širší)
      const [from, to] = level === 3 ? ["-135% 0", "140% 0"] : ["-155% 0", "220% 0"];
      sheen.animate([{ opacity: 1, translate: from }, { opacity: 1, translate: to }], {
        duration: ms * 0.6,
        delay: ms * GLINT_AT[level],
        easing: "cubic-bezier(0.4, 0.1, 0.5, 1)",
      });
      for (let i = 0; i < stars; i++) star(i);
    },
  };
}
