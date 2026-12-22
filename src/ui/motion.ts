// Společný pohyb: křivky pro animace z JS a fyzika karet (odhození švihem, návrat na balík).
// Polohy v čase se počítají dopředu do klíčových snímků, takže animace běží mimo hlavní
// vlákno a při rychlém klepání nezdržuje.

/** Stejné křivky jako --ease-* v base.css (Web Animations proměnné CSS neumí). */
export const EASE = {
  out: "cubic-bezier(0.22, 1, 0.36, 1)",
  inOut: "cubic-bezier(0.65, 0, 0.35, 1)",
  spring: "cubic-bezier(0.34, 1.4, 0.64, 1)",
};

/** Poloha karty proti jejímu místu na balíku (px, stupně). */
export interface Pose {
  x: number;
  y: number;
  rot: number;
}

export const REST: Pose = { x: 0, y: 0, rot: 0 };

export interface Path {
  duration: number;
  at(ms: number): Pose;
}

/** Vyhlazení nezávislé na snímkové frekvenci: podíl cesty k cíli za `dt` ms při časové konstantě `tau`. */
export const follow = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);

/**
 * Let odhozené karty: vyletí rychlostí, jakou ji prst pustil (px/ms), a tíhou se stáčí dolů.
 * Pomalé puštění a klepnutí ji plynule rozjedou na rychlost letu. `reach` je dráha,
 * po které je karta mimo obrazovku.
 */
export function throwPath(from: Pose, vx: number, vy: number, reach: number): Path {
  const speed = Math.hypot(vx, vy);
  const ux = speed ? vx / speed : -1;
  const uy = speed ? vy / speed : 0;
  const cruise = Math.min(4.2, Math.max(1.9, speed));
  const v0 = Math.min(cruise, speed);
  const RAMP = 55;
  const GRAVITY = 0.0016;
  const travel = (t: number) => cruise * t + (v0 - cruise) * RAMP * (1 - Math.exp(-t / RAMP));
  // roztočí se ve směru letu, rychlejší švih víc
  const spin = (ux < 0 ? -1 : 1) * (0.05 + 0.02 * cruise) * Math.max(0.35, Math.abs(ux));
  let duration = 120;
  while (travel(duration) < reach && duration < 700) duration += 10;
  return {
    duration,
    at: (t) => ({
      x: from.x + ux * travel(t),
      y: from.y + uy * travel(t) + 0.5 * GRAVITY * t * t,
      rot: from.rot + spin * t,
    }),
  };
}

/** Návrat puštěné karty na balík: tlumená pružina, která naváže na rychlost prstu. */
export function springBack(from: Pose, vx: number, vy: number): Path {
  const OMEGA = 0.019;
  const DAMPING = 0.74;
  const decay = DAMPING * OMEGA;
  const wd = OMEGA * Math.sqrt(1 - DAMPING * DAMPING);
  const axis = (x0: number, v0: number) => (t: number) =>
    Math.exp(-decay * t) * (x0 * Math.cos(wd * t) + ((v0 + decay * x0) / wd) * Math.sin(wd * t));
  const x = axis(from.x, vx);
  const y = axis(from.y, vy);
  const rot = axis(from.rot, 0);
  return {
    duration: 440,
    at: (t) => (t >= 440 ? REST : { x: x(t), y: y(t), rot: rot(t) }),
  };
}

/** Dráha jako klíčové snímky; `frame` převede polohu (a podíl času 0–1) na styl. */
export function keyframes(path: Path, frame: (pose: Pose, k: number) => Keyframe, step = 24): Keyframe[] {
  const n = Math.max(2, Math.ceil(path.duration / step));
  return Array.from({ length: n + 1 }, (_, i) => frame(path.at((path.duration * i) / n), i / n));
}
