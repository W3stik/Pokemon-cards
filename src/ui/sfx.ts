// Zvuky a vibrace při otevírání balíčků: nastavení, odemčení a události, které volají obrazovky.
// Zvuky skládá Web Audio za běhu, krátké nahrávky fólie je jen doplňují (bez nich nebo offline
// zní čistá syntéza). Prohlížeč zvuk pustí až po interakci uživatele, proto se „odemyká“
// v obsluze klepnutí (unlockAudio).
//
//   sfx/textures.ts  předem vykreslené praskání fólie, tření papíru a odezva místnosti
//   sfx/engine.ts    řetězec (dozvuk, kompresor, strop −4 dB) a správa znějících zvuků
//   sfx/voices.ts    kolik zvuků smí znít najednou
//   sfx/synth.ts     nástroje: papír, fólie, palička, plocha, buben
//   sfx/music.ts     tónina, motiv podle rarity a úhozy nabití (jen noty)
//   sfx/sounds.ts    SOUNDS – zvuky jednotlivých událostí
//   sfx/samples.ts   nahrávky z public/sfx a návod, jak přidat další

import { tierOf } from "./reveal";
import { buildEngine, type Engine, liveLater, stopVoice } from "./sfx/engine";
import { createSampleBank, type SampleBank, SAMPLES } from "./sfx/samples";
import { SOUNDS } from "./sfx/sounds";
import { prepareTextures } from "./sfx/textures";

export { SOUNDS };
export type { Engine };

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
  if (engine) {
    // vypnutí ztiší i to, co právě dohrává, včetně dozvuku; krátký přechod necvakne
    engine.master.gain.setTargetAtTime(prefs.sound ? prefs.volume : 0, engine.ctx.currentTime, 0.015);
    if (!prefs.sound) for (const v of engine.voices) stopVoice(v, engine.ctx.currentTime);
  }
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // nevadí
  }
}

// --- Zvukový řetězec ------------------------------------------------------------

const samples = createSampleBank(SAMPLES);

/**
 * Sestaví zvukový řetězec (viz sfx/engine.ts). Bez `bank` hraje jen syntéza; hodí se nad
 * OfflineAudioContext při ladění zvuků.
 */
export function createEngine(ctx: BaseAudioContext, volume = prefs.volume, bank: SampleBank | null = null): Engine {
  return buildEngine(ctx, volume, bank);
}

// --- Přehrávání ------------------------------------------------------------------

let engine: Engine | null = null;
let sleepTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Probudí zvuk. Kromě „suspended“ (uspaný) se obnovuje i stav „interrupted“, do kterého
 * ho iPhone přepne po hovoru nebo přepnutí aplikace – jinak by zvuk do restartu nehrál.
 */
function wake() {
  const ctx = engine?.ctx as AudioContext | undefined;
  if (ctx && ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => undefined);
}

/** Po chvíli ticha zvuk uspí: běžící AudioContext na telefonu zbytečně bere baterii. */
function sleepLater() {
  clearTimeout(sleepTimer);
  sleepTimer = setTimeout(() => {
    const ctx = engine?.ctx as AudioContext | undefined;
    if (ctx?.state === "running") ctx.suspend().catch(() => undefined);
  }, 8000);
}

if (typeof document !== "undefined") {
  // textury se spočítají předem ve volných chvílích, první klepnutí tak nic nezdrží
  if (prefs.sound) prepareTextures();
  // aplikace v pozadí: uspat hned (probudí ji další klepnutí nebo zvuk)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearTimeout(sleepTimer);
      (engine?.ctx as AudioContext | undefined)?.suspend().catch(() => undefined);
    }
  });
}

/** Zavolat v obsluze klepnutí (pointerdown, click): připraví a odemkne zvuk. */
export function unlockAudio() {
  if (!prefs.sound || typeof AudioContext === "undefined") return;
  if (!engine) {
    engine = createEngine(new AudioContext(), prefs.volume, samples);
    engine.later = liveLater(engine.ctx);
  }
  wake();
  void samples.load(engine.ctx);
  sleepLater();
}

/**
 * Pustí zvuk, když je zapnutý a odemčený. Uspaný kontext má zastavený čas, takže zvuk
 * naplánovaný „teď“ zazní hned po probuzení.
 */
function play(sound: (e: Engine, t: number) => void) {
  if (!prefs.sound || !engine) return;
  wake();
  sound(engine, engine.ctx.currentTime + 0.01);
  sleepLater();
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
  play(SOUNDS.tear);
  vibrate(25);
}

let ripTravel = 0;
/** Trhání prstem pokročilo o `delta` (0–1): praskání fólie a jemné cvaknutí vibrace po kouscích. */
export function sfxRip(delta: number) {
  play((e, t) => SOUNDS.rip(e, t, delta));
  ripTravel += delta;
  if (ripTravel > 0.12) {
    ripTravel = 0;
    // kratší vibraci některé Androidy ignorují
    vibrate(10);
  }
}

export function sfxDeal(count: number) {
  play((e, t) => SOUNDS.deal(e, t, count));
}

/** `dir`: −1 karta letí doleva, 1 doprava. */
export function sfxSwipe(dir = -1) {
  play((e, t) => SOUNDS.swipe(e, t, dir));
}

export function sfxCharge(tier: number, ms: number) {
  play((e, t) => SOUNDS.charge(e, t, tier, ms));
  // vibrace sílí: krátké pulzy se zkracujícími se mezerami
  const pulses = Math.round(2 + tier * 1.5);
  vibrate(Array.from({ length: pulses * 2 - 1 }, (_, i) => (i % 2 ? Math.max(20, 70 - i * 6) : 12 + tier * 4)));
}

/** `ms`: za jak dlouho karta dosedne lícem nahoru. */
export function sfxFlip(ms = 280) {
  play((e, t) => SOUNDS.flip(e, t, ms));
}

/** Odhalení vzácné karty: čím vzácnější (rank z RARITIES), tím bohatší zvuk a delší vibrace. */
export function sfxHit(rank: number) {
  const tier = tierOf(rank);
  play((e, t) => SOUNDS.hit(e, t, tier));
  vibrate(tier >= 4 ? [80, 50, 80, 50, 200] : tier === 3 ? [60, 40, 60, 40, 120] : tier === 2 ? [40, 40, 60] : 30);
}

export function sfxGodPack() {
  play(SOUNDS.god);
  vibrate([60, 40, 60, 40, 60, 120, 250]);
}

/** Balíček vybraný z regálu. */
export function sfxPick() {
  play(SOUNDS.pick);
}

/** Naskenovaná karta přidaná do Mých karet. */
export function sfxAdded() {
  play(SOUNDS.added);
}
