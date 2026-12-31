// Stav hry uložený v prohlížeči (localStorage): neotevřené balíčky a sbírka.
import { t } from "./i18n";
import { isGodPack } from "./pack";
import type { PulledCard, Variant } from "./types";

/** Balíček s předem určeným obsahem (z regálu v obchodě). */
export interface SealedPack {
  cards: { id: string; variant: Variant }[];
}

export interface PullRecord {
  setId: string;
  at: number;
  cards: { id: string; variant: Variant }[];
  /** Byl to god pack. */
  god?: true;
}

/** Kolik kusů odešlo a přišlo směnou duplikátů (klíč „id karty|provedení“). */
export interface TradeLedger {
  out: Record<string, number>;
  in: Record<string, number>;
}

/** Odkud je karta ve vitríně: ze hry (`collection`), nebo skutečná (`real`). */
export type ShowcaseSource = "game" | "real";
export interface ShowcaseCard {
  from: ShowcaseSource;
  id: string;
  variant: Variant;
}
export interface ShowcaseSlot extends ShowcaseCard {
  /** Místo na stránce 0–8 (po řádcích 3 × 3). */
  slot: number;
}
export const SHOWCASE_SLOTS = 9;

/** Pozadí stojanu: číslo karty, barva sady, ilustrace karty, obal sady. */
export type Backdrop = "number" | "color" | "art" | "pack";
const BACKDROPS: Backdrop[] = ["number", "color", "art", "pack"];
/** Jedna karta na stojanu nad stránkou vitríny; může být i na stránce. */
export interface ShowcaseStand extends ShowcaseCard {
  backdrop: Backdrop;
}

export interface GameState {
  version: 1;
  /** Neotevřené balíčky podle sady. */
  packs: Record<string, number>;
  /** Počet kusů: klíč „id karty|provedení“. */
  collection: Record<string, number>;
  /** Kdy byla karta získána poprvé (podle id karty). */
  firstSeen: Record<string, number>;
  /** Počet otevřených balíčků podle sady. */
  opened: Record<string, number>;
  /** Počet otevřených god packů podle sady. */
  godPacks: Record<string, number>;
  /** Posledních několik otevřených balíčků. */
  history: PullRecord[];
  /** Síň slávy: natrvalo uložené god packy (jdou znovu „otevřít“, karty už nepřidávají). */
  hallOfFame: PullRecord[];
  /** Regál v obchodě: 10 nabízených balíčků každé sady. */
  shelf: Record<string, SealedPack[]>;
  /** Vybrané balíčky z regálu čekající na otevření (jsou součástí počtu v `packs`). */
  sealed: Record<string, SealedPack[]>;
  /**
   * Moje karty: naskenované skutečné karty, klíč „id karty v TCGdex|provedení“ → kusy.
   * Jiná id než `collection` (ta jsou z pokemon-tcg-data) a s hrou se nemíchají.
   */
  real: Record<string, number>;
  /** Směny duplikátů; měřák štěstí podle nich pozná, co z balíčků opravdu padlo. */
  traded: TradeLedger;
  /** Vitrína: nejvýš devět vystavených karet, seřazené podle místa. */
  showcase: ShowcaseSlot[];
  /** Stojan ve vitríně; null = prázdný. */
  stand: ShowcaseStand | null;
}

const KEY = "pokemon-packs:state:v1";
const HISTORY_LIMIT = 30;
const HALL_LIMIT = 500;
const VARIANTS: Variant[] = ["normal", "reverse", "pokeball", "masterball"];

const empty = (): GameState => ({
  version: 1,
  packs: {},
  collection: {},
  firstSeen: {},
  opened: {},
  godPacks: {},
  history: [],
  hallOfFame: [],
  shelf: {},
  sealed: {},
  real: {},
  traded: { out: {}, in: {} },
  showcase: [],
  stand: null,
});

// --- Kontrola stavu ----------------------------------------------------------
// Stav z localStorage i ze zálohy může být poškozený nebo ručně upravený,
// proto se z něj převezme jen to, co má správný tvar.

type Json = Record<string, unknown>;
type CardRef = { id: string; variant: Variant };

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const isVariant = (v: unknown): v is Variant => VARIANTS.includes(v as Variant);
const isCollectionKey = (k: string) => k.indexOf("|") > 0 && isVariant(k.slice(k.lastIndexOf("|") + 1));

function numbers(v: unknown, valid: (n: unknown) => n is number, validKey: (k: string) => boolean = () => true) {
  const out: Record<string, number> = {};
  if (isObject(v)) for (const [k, n] of Object.entries(v)) if (validKey(k) && valid(n)) out[k] = n;
  return out;
}

/** Seznam karet balíčku; když je některá položka neplatná, je neplatný celý balíček. */
function cardRefs(v: unknown): CardRef[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const refs: CardRef[] = [];
  for (const c of v) {
    if (!isObject(c) || typeof c.id !== "string" || !isVariant(c.variant)) return null;
    refs.push({ id: c.id, variant: c.variant });
  }
  return refs;
}

function packLists(v: unknown): Record<string, SealedPack[]> {
  const out: Record<string, SealedPack[]> = {};
  if (!isObject(v)) return out;
  for (const [setId, list] of Object.entries(v)) {
    if (!Array.isArray(list)) continue;
    const packs = list.flatMap((p) => {
      const cards = isObject(p) ? cardRefs(p.cards) : null;
      return cards ? [{ cards }] : [];
    });
    if (packs.length) out[setId] = packs;
  }
  return out;
}

/** Vitrína: platná místa bez opakování a jen s kartami, které hráč pořád má. */
function showcaseSlots(v: unknown, owned: Pick<GameState, "collection" | "real">): ShowcaseSlot[] {
  if (!Array.isArray(v)) return [];
  const slots = new Map<number, ShowcaseSlot>();
  const shown = new Set<string>();
  for (const c of v) {
    if (!isObject(c) || typeof c.id !== "string" || !isVariant(c.variant) || !isSlot(c.slot)) continue;
    if (c.from !== "game" && c.from !== "real") continue;
    const card: ShowcaseSlot = { slot: c.slot, from: c.from, id: c.id, variant: c.variant };
    if (slots.has(card.slot) || shown.has(cardOf(card)) || !isOwned(owned, card)) continue;
    slots.set(card.slot, card);
    shown.add(cardOf(card));
  }
  return [...slots.values()].sort((a, b) => a.slot - b.slot);
}

/** Stojan: jen platná karta, kterou hráč pořád má; neznámé pozadí (z novější verze) je číslo. */
function standCard(v: unknown, owned: Pick<GameState, "collection" | "real">): ShowcaseStand | null {
  if (!isObject(v) || typeof v.id !== "string" || !isVariant(v.variant) || (v.from !== "game" && v.from !== "real")) return null;
  const card: ShowcaseCard = { from: v.from, id: v.id, variant: v.variant };
  return isOwned(owned, card) ? { ...card, backdrop: BACKDROPS.find((b) => b === v.backdrop) ?? "number" } : null;
}

const isSlot = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < SHOWCASE_SLOTS;
const cardOf = (c: ShowcaseCard) => `${c.from}:${c.id}|${c.variant}`;
const isOwned = (s: Pick<GameState, "collection" | "real">, c: ShowcaseCard) =>
  Boolean((c.from === "game" ? s.collection : s.real)[collectionKey(c.id, c.variant)]);

/** Kolik znaků smí mít dohromady pole, která tahle verze nezná. */
const UNKNOWN_LIMIT = 200_000;

/**
 * Pole, která tahle verze nezná (zapsala je novější verze na jiném zařízení): nechají se
 * beze změny, jinak by je další uložení a synchronizace smazaly i v účtu. Jen obyčejný
 * JSON a jen do rozumné velikosti; co se nevejde, se vynechá.
 */
function unknownFields(raw: Json): Json {
  const known = empty() as unknown as Json;
  const out: Json = {};
  let left = UNKNOWN_LIMIT;
  for (const [key, value] of Object.entries(raw)) {
    if (Object.hasOwn(known, key) || key === "__proto__" || key.length > 64) continue;
    try {
      const json = JSON.stringify(value);
      if (json === undefined || json.length > left) continue;
      left -= json.length;
      out[key] = JSON.parse(json);
    } catch {
      // není to JSON (cyklus, příliš hluboké zanoření)
    }
  }
  return out;
}

/** Převede neznámá data na platný stav hry; když to vůbec není stav hry, vyhodí chybu. */
export function sanitize(raw: unknown): GameState {
  if (!isObject(raw) || raw.version !== 1 || !isObject(raw.collection)) {
    throw new Error(t.store.notBackup);
  }
  const packs = numbers(raw.packs, isCount);
  const sealed = packLists(raw.sealed);
  // Vybraných balíčků nesmí být víc, než kolik jich hráč má.
  for (const [setId, list] of Object.entries(sealed)) {
    list.length = Math.min(list.length, packs[setId] ?? 0);
    if (list.length === 0) delete sealed[setId];
  }
  const records = (list: unknown): PullRecord[] =>
    Array.isArray(list)
      ? list.flatMap((r): PullRecord[] => {
          if (!isObject(r) || typeof r.setId !== "string" || !isTime(r.at)) return [];
          const cards = cardRefs(r.cards);
          return cards ? [{ setId: r.setId, at: r.at, cards, ...(r.god === true ? { god: true as const } : {}) }] : [];
        })
      : [];
  const history = records(raw.history);
  const collection = numbers(raw.collection, isCount, isCollectionKey);
  const real = numbers(raw.real, isCount, isCollectionKey);
  const traded = isObject(raw.traded) ? raw.traded : {};
  return {
    ...unknownFields(raw),
    version: 1,
    packs,
    collection,
    firstSeen: numbers(raw.firstSeen, isTime),
    opened: numbers(raw.opened, isCount),
    godPacks: numbers(raw.godPacks, isCount),
    history: history.slice(0, HISTORY_LIMIT),
    // Síň slávy je jen pro god packy (dřívější verze tam ukládala i balíčky s UR a vzácnějšími).
    hallOfFame: records(raw.hallOfFame)
      .filter((r) => r.god)
      .slice(0, HALL_LIMIT),
    shelf: packLists(raw.shelf),
    sealed,
    real,
    traded: {
      out: numbers(traded.out, isCount, isCollectionKey),
      in: numbers(traded.in, isCount, isCollectionKey),
    },
    showcase: showcaseSlots(raw.showcase, { collection, real }),
    stand: standCard(raw.stand, { collection, real }),
  };
}

// --- Uložení a souběh více oken ---------------------------------------------

/** Když se uložení nepovede (plné úložiště), platí dál stav v paměti a z úložiště se nečte. */
let storageBroken = false;

/** Text v úložišti, kterému odpovídá `state` v paměti. */
let storedRaw: string | null = null;

/**
 * Stav z úložiště. Když se od posledního čtení nebo uložení nezměnil, stačí ten v paměti: načíst a
 * zkontrolovat velkou sbírku trvá na telefonu přes 100 ms a při roztržení balíčku to bylo vidět.
 */
function readStored(current?: GameState): GameState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    if (current && raw === storedRaw) return current;
    const next = sanitize(JSON.parse(raw));
    storedRaw = raw;
    return next;
  } catch {
    return null;
  }
}

let state = readStored() ?? empty();
const listeners = new Set<(external: boolean) => void>();
const notify = (external = false) => listeners.forEach((fn) => fn(external));

function save() {
  try {
    const raw = JSON.stringify(state);
    localStorage.setItem(KEY, raw);
    storedRaw = raw;
    storageBroken = false;
  } catch {
    // Plné nebo zakázané úložiště: hra běží dál, jen se stav neuloží.
    storageBroken = true;
  }
  notify();
}

/**
 * Každá změna nejdřív načte aktuální uložený stav, takže aplikace otevřená
 * ve dvou oknech (např. nainstalovaná a v prohlížeči) si nepřepíše karty.
 * Když `fn` vyhodí chybu (musí to být dřív, než něco změní), nic se neuloží.
 */
function mutate<T>(fn: (s: GameState) => T): T {
  if (!storageBroken) state = readStored(state) ?? state;
  const result = fn(state);
  // karta, kterou hráč už nemá, zmizí i z vitríny
  if (state.showcase.some((c) => !isOwned(state, c))) state.showcase = state.showcase.filter((c) => isOwned(state, c));
  if (state.stand && !isOwned(state, state.stand)) state.stand = null;
  save();
  return result;
}

// Změna z jiného okna se hned převezme.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY && e.key !== null) return;
    state = readStored() ?? empty();
    notify(true);
  });
}

export const getState = (): GameState => state;

/** Poslední uložení se nepovedlo (plné nebo zakázané úložiště): stav je jen v paměti. */
export const storageFailed = () => storageBroken;

/** Hlásí každou změnu stavu; `external` = přišla z jiného okna, které si ji uložilo samo. */
export function subscribe(fn: (external: boolean) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Funkce, ne konstanta: potřebuje ji už načtení uloženého stavu výš v tomto souboru.
export function collectionKey(cardId: string, variant: Variant): string {
  return `${cardId}|${variant}`;
}

export function addPacks(setId: string, count: number) {
  mutate((s) => {
    s.packs[setId] = (s.packs[setId] ?? 0) + count;
  });
}

export function setShelf(setId: string, packs: SealedPack[]) {
  mutate((s) => {
    s.shelf[setId] = [...packs];
  });
}

/** Vezme balíček z regálu do zásoby a na jeho místo dá nový. */
export function pickFromShelf(setId: string, index: number, replacement: SealedPack) {
  mutate((s) => {
    const shelf = s.shelf[setId];
    if (!shelf?.[index]) throw new Error(t.store.noShelfPack);
    (s.sealed[setId] ??= []).push(shelf[index]);
    shelf[index] = replacement;
    s.packs[setId] = (s.packs[setId] ?? 0) + 1;
  });
}

/** Další vybraný balíček sady, který se otevře jako první (bez odebrání). */
export const nextSealed = (setId: string): SealedPack | undefined => state.sealed[setId]?.[0];

export const unopenedTotal = () => Object.values(state.packs).reduce((a, b) => a + b, 0);

/** Zapíše jeden otevřený balíček do stavu (bez uložení). Vrací klíče karet, které jsou nové. */
function applyOpening(s: GameState, setId: string, cards: PulledCard[], now: number): Set<string> {
  if (!s.packs[setId]) throw new Error(t.store.noPack);
  s.packs[setId] -= 1;
  if (s.packs[setId] === 0) delete s.packs[setId];
  s.sealed[setId]?.shift();
  if (s.sealed[setId]?.length === 0) delete s.sealed[setId];

  const fresh = new Set<string>();
  for (const { card, variant } of cards) {
    const key = collectionKey(card.id, variant);
    if (!s.collection[key]) fresh.add(key);
    s.collection[key] = (s.collection[key] ?? 0) + 1;
    s.firstSeen[card.id] ??= now;
  }
  s.opened[setId] = (s.opened[setId] ?? 0) + 1;
  const god = isGodPack(cards);
  if (god) s.godPacks[setId] = (s.godPacks[setId] ?? 0) + 1;
  const record: PullRecord = {
    setId,
    at: now,
    cards: cards.map((c) => ({ id: c.card.id, variant: c.variant })),
    ...(god ? { god: true as const } : {}),
  };
  s.history.unshift(record);
  s.history.length = Math.min(s.history.length, HISTORY_LIMIT);
  if (god) {
    s.hallOfFame.unshift(record);
    s.hallOfFame.length = Math.min(s.hallOfFame.length, HALL_LIMIT);
  }
  return fresh;
}

/** Odebere balíček ze zásoby a přidá jeho karty do sbírky. Vrací id karet, které jsou nové. */
export function recordOpening(setId: string, cards: PulledCard[]): Set<string> {
  return mutate((s) => applyOpening(s, setId, cards, Date.now()));
}

/**
 * Zapíše víc otevřených balíčků jedním uložením („Otevřít vše“). Dřív se celý stav
 * (s plnou sbírkou kolem 1 MB) načítal a ukládal pro každý balíček zvlášť.
 * Vrací nové karty pro každý balíček.
 */
export function recordOpenings(setId: string, packs: PulledCard[][]): Set<string>[] {
  const now = Date.now();
  // každý balíček má vlastní čas (Síň slávy podle něj balíčky rozlišuje)
  return mutate((s) => packs.map((cards, i) => applyOpening(s, setId, cards, now + i)));
}

/** Doplní do Síně slávy god packy z historie, které tam ještě nejsou (otevřené před jejím zavedením). */
export function addToHall(records: PullRecord[]) {
  if (records.length === 0) return;
  mutate((s) => {
    const known = new Set(s.hallOfFame.map((r) => `${r.setId}@${r.at}`));
    const fresh = records.filter((r) => r.god && !known.has(`${r.setId}@${r.at}`));
    s.hallOfFame = [...s.hallOfFame, ...fresh].sort((a, b) => b.at - a.at).slice(0, HALL_LIMIT);
  });
}

/** Počty kusů karty podle provedení. */
export function countsFor(cardId: string): Partial<Record<Variant, number>> {
  const out: Partial<Record<Variant, number>> = {};
  for (const variant of VARIANTS) {
    const n = state.collection[collectionKey(cardId, variant)];
    if (n) out[variant] = n;
  }
  return out;
}

export const totalCount = (cardId: string) =>
  Object.values(countsFor(cardId)).reduce((a, b) => a + (b ?? 0), 0);

/** Souhrn stavu pro potvrzovací dotazy: kusy karet (ze hry i naskenované) a neotevřené balíčky. */
export function stateSummary(s: GameState = state) {
  const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
  return { cards: sum(s.collection) + sum(s.real), packs: sum(s.packs) };
}

/** Moje karty: přidá (nebo při záporném `count` ubere) kusy naskenované karty. */
export function addReal(cardId: string, variant: Variant, count = 1) {
  mutate((s) => {
    const key = collectionKey(cardId, variant);
    const next = (s.real[key] ?? 0) + count;
    if (next > 0) s.real[key] = next;
    else delete s.real[key];
  });
}

/** Moje karty: kusy podle provedení jedné karty. */
export function realCounts(cardId: string): Partial<Record<Variant, number>> {
  const out: Partial<Record<Variant, number>> = {};
  for (const v of VARIANTS) {
    const n = state.real[collectionKey(cardId, v)];
    if (n) out[v] = n;
  }
  return out;
}

// --- Směna duplikátů -----------------------------------------------------------
// Pravidla a ceny jsou v trade.ts; tady je jen zápis a pojistka, že nezmizí poslední kus.

export type TradeErrorCode =
  | "unknown_card" // kartu, kterou hráč chce, aplikace nezná
  | "already_owned" // chtěnou kartu už má
  | "no_price" // chtěná karta nemá cenu
  | "empty_offer" // nic nenabízí
  | "offer_no_price" // nabízená karta nemá cenu nebo ji aplikace nezná
  | "not_enough_copies" // nabízí víc kusů, než má navíc (poslední kus zůstává)
  | "too_little"; // nabídka na kartu nestačí

export class TradeError extends Error {
  constructor(public code: TradeErrorCode) {
    super(code);
  }
}

/**
 * Vymění nabídnuté kusy za jeden kus karty (normální provedení) jedním uložením.
 * `verify` dostane čerstvě načtený stav a chybou TradeError směnu zastaví; pak se nic nezmění.
 */
export function recordTrade(wantedId: string, offer: Record<string, number>, verify: (s: GameState) => void) {
  mutate((s) => {
    verify(s);
    const items = Object.entries(offer);
    if (items.length === 0) throw new TradeError("empty_offer");
    if (items.some(([key, n]) => !isCount(n) || n >= (s.collection[key] ?? 0))) throw new TradeError("not_enough_copies");
    const add = (r: Record<string, number>, key: string, n: number) => (r[key] = (r[key] ?? 0) + n);
    for (const [key, n] of items) {
      s.collection[key] -= n;
      add(s.traded.out, key, n);
    }
    const key = collectionKey(wantedId, "normal");
    add(s.collection, key, 1);
    add(s.traded.in, key, 1);
    s.firstSeen[wantedId] ??= Date.now();
  });
}

/** Kolik kusů opravdu padlo z balíčků: sbírka bez směn. Z toho počítá měřák štěstí (luck.ts). */
export function pulledCounts(s: GameState = state): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of new Set([...Object.keys(s.collection), ...Object.keys(s.traded.out)])) {
    const n = (s.collection[key] ?? 0) - (s.traded.in[key] ?? 0) + (s.traded.out[key] ?? 0);
    if (n > 0) out[key] = n;
  }
  return out;
}

// --- Vitrína --------------------------------------------------------------------

/** Vystaví kartu na místo 0–8 (co tam bylo, nahradí). Vystavená karta se jen přesune. Vrací false, když ji hráč nemá. */
export function setShowcase(slot: number, card: ShowcaseCard): boolean {
  return mutate((s) => {
    if (!isSlot(slot) || !isOwned(s, card)) return false;
    const { from, id, variant } = card;
    s.showcase = [...s.showcase.filter((c) => c.slot !== slot && cardOf(c) !== cardOf(card)), { slot, from, id, variant }].sort(
      (a, b) => a.slot - b.slot,
    );
    return true;
  });
}

/** Přesune kartu na jiné místo; když je obsazené, karty se prohodí. */
export function moveShowcase(from: number, to: number) {
  if (!isSlot(from) || !isSlot(to) || from === to) return;
  mutate((s) => {
    if (!s.showcase.some((c) => c.slot === from)) return;
    s.showcase = s.showcase
      .map((c) => (c.slot === from ? { ...c, slot: to } : c.slot === to ? { ...c, slot: from } : c))
      .sort((a, b) => a.slot - b.slot);
  });
}

export function removeShowcase(slot: number) {
  mutate((s) => {
    s.showcase = s.showcase.filter((c) => c.slot !== slot);
  });
}

/** Postaví kartu na stojan (pozadí zůstane). Vrací false, když ji hráč nemá. */
export function setStand({ from, id, variant }: ShowcaseCard): boolean {
  return mutate((s) => {
    if (!isOwned(s, { from, id, variant })) return false;
    s.stand = { from, id, variant, backdrop: s.stand?.backdrop ?? "number" };
    return true;
  });
}

export function setBackdrop(backdrop: Backdrop) {
  mutate((s) => {
    if (s.stand) s.stand = { ...s.stand, backdrop };
  });
}

export function removeStand() {
  mutate((s) => {
    s.stand = null;
  });
}

export function exportState(): string {
  return JSON.stringify(state, null, 1);
}

/** Přečte a zkontroluje zálohu (zatím ji nepoužije). */
export function parseBackup(json: string): GameState {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error(t.store.badJson);
  }
  return sanitize(raw);
}

/** Nahradí celý stav; pole neznámá této verzi nesmí po předchozím hráči zůstat. */
function replaceState(s: GameState, next: GameState) {
  for (const key of Object.keys(s)) delete (s as unknown as Json)[key];
  Object.assign(s, next);
}

/** Nahradí celý stav zálohou. */
export function importState(backup: string | GameState) {
  const next = typeof backup === "string" ? parseBackup(backup) : sanitize(backup);
  mutate((s) => replaceState(s, next));
}

export function resetState() {
  mutate((s) => replaceState(s, empty()));
}
