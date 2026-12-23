// Synchronizace sbírky s účtem: sbírka se dál ukládá v prohlížeči (funguje i offline),
// cloud je kopie navíc a most mezi zařízeními.
//  - po přihlášení: v cloudu nic → nahraje se sbírka z prohlížeče; prázdný prohlížeč
//    → stáhne se z cloudu; obě jiné → hráč vybere, kterou si nechat
//  - sbírka v prohlížeči patří poslednímu přihlášenému (owner); když se přihlásí jiný
//    hráč, nahradí se jeho sbírkou z cloudu (nic se nemíchá ani neptá)
//  - změny se odešlou pár vteřin po poslední (otevření balíčků jich udělá víc najednou)
//    a hned při odchodu z aplikace; bez připojení počkají
//  - při spuštění a návratu do aplikace se stáhne novější verze z jiného zařízení;
//    když se mezitím změnila i tady, hráč vybere
// Kterou verzi cloud má, se pozná podle času uložení (updated_at), jen porovnáním na shodu.
import { CloudError, cloudEnabled, currentSession, onSessionChange, pullCollection, pushCollection, type RemoteCollection } from "./cloud";
import { locale, t } from "./i18n";
import { exportState, getState, type GameState, importState, resetState, sanitize, stateSummary, subscribe } from "./store";
import { h } from "./ui/dom";
import { openModal } from "./ui/modal";

export type SyncStatus = "off" | "syncing" | "ok" | "offline" | "error";

const META_KEY = "pokemon-packs:cloud-sync";
const PUSH_DELAY = 4000;

interface Meta {
  /** updated_at verze, kterou má cloud i tento prohlížeč. */
  syncedAt: string | null;
  /** Sbírka se tu od té doby změnila a ještě se neodeslala. */
  dirty: boolean;
  /** Komu patří sbírka v prohlížeči (userId); null = sbírka z doby před účty. */
  owner: string | null;
}

function loadMeta(): Meta {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) ?? "null");
    return {
      syncedAt: typeof m?.syncedAt === "string" ? m.syncedAt : null,
      dirty: Boolean(m?.dirty),
      owner: typeof m?.owner === "string" ? m.owner : null,
    };
  } catch {
    return { syncedAt: null, dirty: false, owner: null };
  }
}

let meta = loadMeta();
const saveMeta = () => {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // nevadí
  }
};

let status: SyncStatus = "off";
let lastSync: Date | null = null;
const listeners = new Set<() => void>();
export const syncStatus = () => ({ status, lastSync });
export function onSyncChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function setStatus(next: SyncStatus) {
  status = next;
  if (next === "ok") lastSync = new Date();
  listeners.forEach((fn) => fn());
}

/** Stejný okamžik: aplikace posílá čas jako „…Z“, databáze ho vrací jako „…+00:00“. */
export const sameTime = (a: string, b: string | null) => b !== null && Date.parse(a) === Date.parse(b);

const isBlank = (v: unknown): boolean => v === null || v === undefined || (typeof v === "object" && Object.values(v).every(isBlank));

/**
 * Stejný obsah bez ohledu na pořadí klíčů (databáze jsonb si je řadí po svém, v seznamech pořadí platí).
 * Pole stavu, které chybí, je totéž co prázdné: po přidání nového pole by se jinak
 * aplikace ptala, kterou sbírku nechat, i když se v ničem neliší.
 */
function sameContent(x: object, y: object): boolean {
  const filled = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => !isBlank(v)));
  const [a, b] = [filled(x), filled(y)];
  const ordered = (_key: string, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([p], [q]) => (p < q ? -1 : 1)))
      : value;
  return JSON.stringify(a, ordered) === JSON.stringify(b, ordered);
}

/** Co udělat po přihlášení (čistá funkce kvůli testům). */
export function firstSyncAction(local: GameState, remote: GameState | null): "upload" | "download" | "same" | "ask" {
  if (!remote) return "upload";
  if (sameContent(local, remote)) return "same";
  const l = stateSummary(local);
  if (l.cards + l.packs === 0) return "download";
  const r = stateSummary(remote);
  if (r.cards + r.packs === 0) return "upload";
  return "ask";
}

/** Hráč vybere, kterou sbírku si nechat (ze zařízení, nebo z účtu). */
function askWhich(local: GameState, remote: GameState): Promise<"local" | "remote"> {
  return new Promise((resolve) => {
    const l = stateSummary(local);
    const r = stateSummary(remote);
    let close = () => {};
    const option = (choice: "local" | "remote", title: string, sum: { cards: number; packs: number }) =>
      h(
        "button",
        {
          class: "keep__option",
          type: "button",
          onclick: () => {
            resolve(choice);
            close();
          },
        },
        h("span", { class: "t-name" }, title),
        h("span", { class: "num" }, sum.cards.toLocaleString(locale)),
        h("span", { class: "t-note" }, t.account.cards(sum.cards)),
        h("span", { class: "t-note" }, t.account.unopened(sum.packs)),
        h("span", { class: "keep__pick" }, t.account.keep),
      );
    close = openModal(
      h(
        "div",
        { class: "keep" },
        h("h2", null, t.account.conflictTitle),
        h("p", null, t.account.conflictText),
        h("div", { class: "keep__options" }, option("remote", t.account.fromAccount, r), option("local", t.account.fromDevice, l)),
      ),
    );
  });
}

/** Prohlížeč a cloud mají stejnou verzi sbírky přihlášeného hráče. */
function synced(updatedAt: string | null) {
  meta = { syncedAt: updatedAt, dirty: false, owner: currentSession()?.userId ?? meta.owner };
  saveMeta();
}

let applying = false;
/** Změní sbírku v prohlížeči bez odeslání zpátky do cloudu. */
function quietly(change: () => void) {
  applying = true;
  try {
    change();
  } finally {
    applying = false;
  }
}

/** Převezme sbírku z cloudu. */
function apply(remote: RemoteCollection, state: GameState) {
  quietly(() => importState(state));
  synced(remote.updatedAt);
}

const failed = (err: unknown) => setStatus(err instanceof CloudError && err.code === "offline" ? "offline" : "error");

let pushing: Promise<void> | null = null;
/** Odešle sbírku z prohlížeče do cloudu. */
async function push() {
  if (!currentSession()) return;
  if (pushing) return pushing;
  pushing = (async () => {
    setStatus("syncing");
    const updatedAt = new Date().toISOString();
    try {
      await pushCollection(JSON.parse(exportState()), updatedAt);
      synced(updatedAt);
      setStatus("ok");
    } catch (err) {
      failed(err);
    } finally {
      pushing = null;
    }
  })();
  return pushing;
}

let pushTimer: ReturnType<typeof setTimeout> | undefined;
function schedulePush() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, PUSH_DELAY);
}

/** Po přihlášení: srovná sbírku v prohlížeči a v cloudu. */
async function firstSync() {
  setStatus("syncing");
  try {
    const remote = await pullCollection();
    const remoteState = remote ? sanitize(remote.state) : null;
    const action = firstSyncAction(getState(), remoteState);
    if (action === "upload") return push();
    if (action === "same" || action === "download") {
      apply(remote!, remoteState!);
      return setStatus("ok");
    }
    const choice = await askWhich(getState(), remoteState!);
    if (choice === "remote") {
      apply(remote!, remoteState!);
      setStatus("ok");
    } else await push();
  } catch (err) {
    failed(err);
  }
}

/**
 * Přihlásil se jiný hráč, než komu patří sbírka v prohlížeči: ta se hned vyprázdní
 * (cizí karty nesmí ani vidět, ani odeslat do svého účtu) a stáhne se jeho sbírka.
 * Bez připojení zůstane prázdná, dokud se nestáhne (syncNow při návratu do aplikace).
 */
async function switchUser() {
  clearTimeout(pushTimer);
  quietly(() => resetState());
  synced(null);
  await syncNow();
}

/** Při spuštění a návratu do aplikace: převezme novější verzi z jiného zařízení. */
export async function syncNow() {
  if (!currentSession()) return;
  setStatus("syncing");
  try {
    const remote = await pullCollection();
    if (!remote || sameTime(remote.updatedAt, meta.syncedAt)) {
      // cloud se od posledně nezměnil: stačí odeslat, co se změnilo tady
      if (meta.dirty || !remote) return push();
      return setStatus("ok");
    }
    const remoteState = sanitize(remote.state);
    if (!meta.dirty || firstSyncAction(getState(), remoteState) === "same") {
      apply(remote, remoteState);
      return setStatus("ok");
    }
    // změnilo se na obou místech
    const choice = await askWhich(getState(), remoteState);
    if (choice === "remote") {
      apply(remote, remoteState);
      setStatus("ok");
    } else await push();
  } catch (err) {
    failed(err);
  }
}

/**
 * Před odhlášením: hned odešle neodeslané změny. Vrátí false, když se to nepovedlo
 * (bez připojení) – změny pak zůstanou jen v tomto prohlížeči do dalšího přihlášení.
 */
export async function flushSync(): Promise<boolean> {
  clearTimeout(pushTimer);
  if (meta.dirty) await push();
  return !meta.dirty;
}

/** Spustí synchronizaci (jednou při startu aplikace). */
export function initSync() {
  if (!cloudEnabled()) return;
  subscribe(() => {
    if (applying || !currentSession()) return;
    if (!meta.dirty) {
      meta.dirty = true;
      saveMeta();
    }
    schedulePush();
  });
  // reaguje jen na přihlášení jiného účtu / odhlášení (ne na obnovení tokenu či změnu hesla)
  let knownUser = currentSession()?.userId ?? null;
  onSessionChange((s) => {
    if ((s?.userId ?? null) === knownUser) return;
    knownUser = s?.userId ?? null;
    if (!s) {
      // odhlášení: sbírka zůstane schovaná v prohlížeči (patří dál odhlášenému hráči)
      clearTimeout(pushTimer);
      setStatus("off");
    } else if (meta.owner === s.userId) syncNow();
    else if (meta.owner) switchUser();
    else firstSync();
  });
  document.addEventListener("visibilitychange", () => {
    if (!currentSession()) return;
    if (document.hidden) {
      // odchod z aplikace: neodeslané změny hned
      if (meta.dirty) {
        clearTimeout(pushTimer);
        push();
      }
    } else syncNow();
  });
  window.addEventListener("online", () => {
    if (currentSession() && meta.dirty) push();
  });
  if (currentSession()) syncNow();
}
