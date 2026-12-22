// Zvuky a vibrace při otevírání balíčků: nastavení, odemčení a události, které volají obrazovky.
// Všechny zvuky jsou hotové nahrávky (skutečné karty, fólie a nástroje), nic se nesyntetizuje.
// Prohlížeč zvuk pustí až po interakci uživatele, proto se „odemyká“ v obsluze klepnutí (unlockAudio).
//
//   sfx/events.ts  který zvuk patří ke které události
//   sfx/player.ts  stažení, dekódování a přehrávání výřezů
//   sfx/voices.ts  kolik zvuků smí znít najednou
//   sfx/sprite.ts  kde v souborech public/sfx zvuky leží (generuje scripts/build-sfx.mjs)

import { tierOf } from "./reveal";
import { EVENTS } from "./sfx/events";
import { createLibrary, createPlayer, type Player } from "./sfx/player";

export interface FxPrefs {
  sound: boolean;
  vibrate: boolean;
  /** Hlasitost zvuků 0–1. */
  volume: number;
}

const PREFS_KEY = "pokemon-packs:fx";
const DEFAULTS: FxPrefs = { sound: true, vibrate: true, volume: 1 };

/**
 * Nastavení z úložiště zkontroluje: neplatná hodnota (třeba hlasitost, která není číslo)
 * by shodila zvukový řetězec – a s ním i obsluhu klepnutí, ve které se zvuk odemyká.
 */
export function sanitizeFxPrefs(raw: unknown): FxPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    sound: typeof r.sound === "boolean" ? r.sound : DEFAULTS.sound,
    vibrate: typeof r.vibrate === "boolean" ? r.vibrate : DEFAULTS.vibrate,
    volume: typeof r.volume === "number" && Number.isFinite(r.volume) ? Math.min(1, Math.max(0, r.volume)) : DEFAULTS.volume,
  };
}

let prefs: FxPrefs = (() => {
  try {
    return sanitizeFxPrefs(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}"));
  } catch {
    return { ...DEFAULTS };
  }
})();

export const fxPrefs = (): FxPrefs => ({ ...prefs });

export function setFxPrefs(change: Partial<FxPrefs>) {
  prefs = sanitizeFxPrefs({ ...prefs, ...change });
  if (player) {
    // krátký přechod hlasitosti necvakne
    player.master.gain.setTargetAtTime(prefs.sound ? prefs.volume : 0, player.ctx.currentTime, 0.015);
    if (!prefs.sound) player.stopAll();
  }
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // nevadí
  }
}

// --- Přehrávání ------------------------------------------------------------------

const library = createLibrary();
let player: Player | null = null;
let sleepTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Probudí zvuk. Kromě „suspended“ (uspaný) se obnovuje i stav „interrupted“, do kterého
 * ho iPhone přepne po hovoru nebo přepnutí aplikace – jinak by zvuk do restartu nehrál.
 */
function wake() {
  const ctx = player?.ctx as AudioContext | undefined;
  if (ctx && ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => undefined);
}

/** Musí být delší než nejdelší zvuk (god pack, 8,8 s), jinak by ho uťalo. */
const SLEEP_MS = 12_000;

/** Po chvíli ticha zvuk uspí: běžící AudioContext na telefonu zbytečně bere baterii. */
function sleepLater() {
  clearTimeout(sleepTimer);
  sleepTimer = setTimeout(() => {
    const ctx = player?.ctx as AudioContext | undefined;
    if (ctx?.state === "running") ctx.suspend().catch(() => undefined);
  }, SLEEP_MS);
}

if (typeof document !== "undefined") {
  // stáhnout a dekódovat předem ve volné chvíli, aby zazněl i první dotyk; offline kontext
  // na rozdíl od živého klepnutí nepotřebuje
  if (prefs.sound && typeof OfflineAudioContext !== "undefined") {
    const prepare = () => void library.load(new OfflineAudioContext(2, 1, 44100));
    if ("requestIdleCallback" in window) requestIdleCallback(prepare, { timeout: 3000 });
    else setTimeout(prepare, 1500);
  }
  // aplikace v pozadí: uspat hned (probudí ji další klepnutí nebo zvuk)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearTimeout(sleepTimer);
      (player?.ctx as AudioContext | undefined)?.suspend().catch(() => undefined);
    }
  });
}

/** Zavolat v obsluze klepnutí (pointerdown, click): připraví a odemkne zvuk. */
export function unlockAudio() {
  if (!prefs.sound || typeof AudioContext === "undefined") return;
  player ??= createPlayer(new AudioContext(), prefs.volume, library);
  wake();
  void library.load(player.ctx);
  sleepLater();
}

/**
 * Pustí zvuk, když je zapnutý a odemčený. Uspaný kontext má zastavený čas, takže zvuk
 * naplánovaný „teď“ zazní hned po probuzení. Po prvním klepnutí se zvuky ještě dekódují,
 * krátké zpoždění nevadí; pozdější zvuk by už k obrazu nepatřil.
 */
const PATIENCE_MS = 400;
function play(sound: (p: Player) => void) {
  if (!prefs.sound || !player) return;
  wake();
  sleepLater();
  const p = player;
  const asked = performance.now();
  void library.load(p.ctx).then(() => {
    if (prefs.sound && performance.now() - asked < PATIENCE_MS) sound(p);
  });
}

// --- Vibrace -------------------------------------------------------------------

function vibrate(pattern: number | number[]) {
  if (!prefs.vibrate || typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  // Před prvním klepnutím prohlížeč vibraci zablokuje a zapíše chybu do konzole.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // nevadí
  }
}

// --- Události ------------------------------------------------------------------

export function sfxTear() {
  play(EVENTS.tear);
  vibrate(25);
}

let ripTravel = 0;
/** Trhání prstem pokročilo o `delta` (0–1): praskání fólie a jemné cvaknutí vibrace po kouscích. */
export function sfxRip(delta: number) {
  play((p) => EVENTS.rip(p, delta));
  ripTravel += delta;
  if (ripTravel > 0.12) {
    ripTravel = 0;
    // kratší vibraci některé Androidy ignorují
    vibrate(10);
  }
}

/** Karty vyjíždějí z obalu. */
export function sfxDeal() {
  play(EVENTS.deal);
}

/** `dir`: −1 karta letí doleva, 1 doprava. */
export function sfxSwipe(dir = -1) {
  play((p) => EVENTS.swipe(p, dir));
}

export function sfxCharge(tier: number, ms: number) {
  play((p) => EVENTS.charge(p, tier, ms));
  // vibrace sílí: krátké pulzy se zkracujícími se mezerami
  const pulses = Math.round(2 + tier * 1.5);
  vibrate(Array.from({ length: pulses * 2 - 1 }, (_, i) => (i % 2 ? Math.max(20, 70 - i * 6) : 12 + tier * 4)));
}

/** Otočení karty, dosedne za 280 ms. */
export function sfxFlip() {
  play(EVENTS.flip);
}

/** Odhalení vzácné karty: čím vzácnější (rank z RARITIES), tím bohatší zvuk a delší vibrace. */
export function sfxHit(rank: number) {
  const tier = tierOf(rank);
  play((p) => EVENTS.hit(p, tier));
  vibrate(tier >= 4 ? [80, 50, 80, 50, 200] : tier === 3 ? [60, 40, 60, 40, 120] : tier === 2 ? [40, 40, 60] : 30);
}

export function sfxGodPack() {
  play(EVENTS.god);
  vibrate([60, 40, 60, 40, 60, 120, 250]);
}

/** Balíček vybraný z regálu. */
export function sfxPick() {
  play(EVENTS.pick);
}

/** Naskenovaná karta přidaná do Mých karet. */
export function sfxAdded() {
  play(EVENTS.added);
}
