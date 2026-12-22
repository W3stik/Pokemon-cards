// Hudební podoba aplikace: jedna tónina (D dur) a jeden motiv, který roste s raritou.
// Běžná vzácná karta zahraje jeho první dva tóny, zlatá celou frázi a god pack ještě
// odpověď. Každá úroveň začíná stejně, takže hráč podle délky pozná, co mu padlo.
//
// Tady jsou jen noty (čísla MIDI), hrají je nástroje v synth.ts.
import type { Tier } from "../reveal";

export interface Note {
  midi: number;
  /** Začátek v dobách fráze (délku doby dává `beat`). */
  at: number;
  /** Síla úhozu 0–1. */
  vel: number;
}

export interface Chord {
  at: number;
  notes: number[];
  /** Basový tón úderu pod akordem. */
  bass: number;
}

export interface Phrase {
  /** Délka doby v sekundách: vzácnější karta má víc času, fráze je klidnější. */
  beat: number;
  melody: Note[];
  chords: Chord[];
  /** Kdy (v dobách) začne doznívat poslední akord. */
  end: number;
}

/** Stupně D dur; všechno, co zazní, je z nich. */
const SCALE = new Set([2, 4, 6, 7, 9, 11, 1]);
export const inKey = (midi: number) => SCALE.has(((midi % 12) + 12) % 12);

// A4 D5 E5 F#5 | A5 | B5 C#6 | D6: kvarta vzhůru a pak po stupních až domů do D
const THEME: Note[] = [
  { midi: 69, at: 0, vel: 0.7 },
  { midi: 74, at: 1, vel: 0.9 },
  { midi: 76, at: 2, vel: 0.75 },
  { midi: 78, at: 3, vel: 0.9 },
  { midi: 81, at: 4, vel: 1 },
  { midi: 83, at: 7, vel: 0.85 },
  { midi: 85, at: 8.5, vel: 0.85 },
  { midi: 86, at: 10, vel: 1 },
];

// Odpověď god packu: téma dojde místo domů do h moll a teprve pak o tercii výš do D
const ANSWER: Note[] = [
  { midi: 88, at: 13, vel: 0.9 },
  { midi: 90, at: 15, vel: 1 },
];

const HOME: Chord = { at: 0, notes: [57, 62, 64, 66], bass: 50 }; // Dadd9
const PLAGAL: Chord = { at: 4, notes: [55, 62, 66, 71], bass: 43 }; // Gmaj7
const LIFT: Chord = { at: 7, notes: [57, 61, 64, 71], bass: 45 }; // Aadd9
const ARRIVE = [57, 62, 66, 69, 76]; // Dadd9 v širší poloze

/** Kolik tónů motivu zazní podle úrovně rarity (0 jen náznak … 4 celá fráze). */
const LENGTH: Record<Tier, number> = { 0: 1, 1: 2, 2: 4, 3: 5, 4: 8 };

const PHRASES: Record<Tier, Omit<Phrase, "melody">> = {
  0: { beat: 0.12, chords: [], end: 0 },
  1: { beat: 0.115, chords: [], end: 1 },
  2: { beat: 0.12, chords: [HOME], end: 3 },
  3: { beat: 0.15, chords: [HOME, PLAGAL, { at: 8, notes: ARRIVE, bass: 50 }], end: 8 },
  4: { beat: 0.165, chords: [HOME, PLAGAL, LIFT, { at: 10, notes: ARRIVE, bass: 50 }], end: 10 },
};

export function phraseFor(tier: Tier): Phrase {
  return { ...PHRASES[tier], melody: THEME.slice(0, LENGTH[tier]) };
}

export const GOD_PHRASE: Phrase = {
  beat: 0.17,
  melody: [...THEME, ...ANSWER],
  chords: [
    HOME,
    PLAGAL,
    LIFT,
    { at: 10, notes: [59, 62, 66, 69], bass: 47 }, // Hm7
    { at: 11.5, notes: [55, 62, 66, 71], bass: 43 }, // Gmaj7
    { at: 13, notes: [57, 61, 64, 69], bass: 45 }, // A
    { at: 15, notes: [...ARRIVE, 78], bass: 50 },
  ],
  end: 15,
};

/** Nabití stojí na dominantě (A), kterou odhalení rozvede do D; vzácnější má plnější akord. */
export function chargeChord(tier: number): number[] {
  return [57, 64, 69, 67, 71].slice(0, 2 + Math.max(0, Math.min(3, tier - 1)));
}

const LADDER = [57, 64, 67, 69, 71, 73];

/**
 * Zrychlující úhozy nabití: `at` je podíl z celé délky (0–1), takže sedí na jakékoli `ms`.
 * Stoupají a končí citlivým tónem C#, který tíhne do D, kde začíná odhalení.
 */
export function chargePulses(tier: number, seconds: number): Note[] {
  const count = Math.max(2, Math.min(14, Math.round(seconds * (5 + tier))));
  return Array.from({ length: count }, (_, i) => {
    const p = i / count;
    return {
      midi: LADDER[Math.max(0, LADDER.length - (count - i))],
      // mezery se ke konci zkracují zhruba na polovinu
      at: p * (1.35 - 0.35 * p),
      vel: 0.25 + 0.6 * p,
    };
  });
}
