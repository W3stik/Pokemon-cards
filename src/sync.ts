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
// Uložení je podmíněné: projde, jen když je v cloudu pořád verze, ze které sbírka tady vychází.
// Jinak se nic nepřepíše a hráč vybere. V okně běží vždy nejvýš jedna synchronizace.
import { accountReplaced, CloudError, cloudEnabled, currentSession, onSessionChange, pullCollection, pushCollection, type RemoteCollection } from "./cloud";
import { locale, t } from "./i18n";
import { exportState, getState, type GameState, importState, resetState, sanitize, stateSummary, storageFailed, subscribe } from "./store";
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
  /**
   * Časy odeslaných verzí, na které nepřišla odpověď (zavřená stránka, výpadek). Když je
   * některá z nich v cloudu, je to naše vlastní verze, ne změna z jiného zařízení.
   */
  sent: string[];
}

function loadMeta(): Meta {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) ?? "null");
    return {
      syncedAt: typeof m?.syncedAt === "string" ? m.syncedAt : null,
      dirty: Boolean(m?.dirty),
      owner: typeof m?.owner === "string" ? m.owner : null,
      sent: Array.isArray(m?.sent) ? m.sent.filter((x: unknown) => typeof x === "string") : [],
    };
  } catch {
    return { syncedAt: null, dirty: false, owner: null, sent: [] };
  }
}

let meta = loadMeta();
/** Tohle okno změnilo sbírku a ještě ji neodeslalo; `changes` pozná změnu během odesílání. */
let unsent = false;
let changes = 0;

const saveMeta = () => {
  // Sbírka se do úložiště nevešla: záznam zůstane u té, která v něm opravdu je. Po novém
  // spuštění se tak stáhne novější z cloudu a stará se nevydává za uloženou.
  if (storageFailed()) return;
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // nevadí
  }
};

/** Druhé okno mohlo mezitím synchronizovat: platí jeho záznam. */
function refreshMeta() {
  if (storageFailed()) return;
  const stored = loadMeta();
  meta = { ...stored, dirty: stored.dirty || unsent };
}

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

/** Hráč vybere, kterou sbírku si nechat (ze zařízení, nebo z účtu); null = okno zavřel bez volby. */
function askWhich(local: GameState, remote: GameState): Promise<"local" | "remote" | null> {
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
      "",
      undefined,
      () => resolve(null),
    );
  });
}

/** Cloud má verzi `updatedAt`; `clean` = a prohlížeč přesně tu samou. */
function synced(updatedAt: string | null, clean = true) {
  unsent = !clean;
  meta = { syncedAt: updatedAt, dirty: !clean, owner: currentSession()?.userId ?? meta.owner, sent: [] };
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

/** Odešle sbírku místo verze `base`. False = v cloudu je mezitím jiná a nic se nepřepsalo. */
async function send(base: string | null, live: () => boolean): Promise<boolean> {
  const sentChanges = changes;
  const updatedAt = new Date().toISOString();
  meta.sent = [...meta.sent, updatedAt].slice(-5);
  saveMeta();
  const saved = await pushCollection(JSON.parse(exportState()), updatedAt, base);
  // změna během odesílání zůstává neodeslaná
  if (saved && live()) synced(updatedAt, changes === sentChanges);
  return saved;
}

/**
 * Srovná sbírku v prohlížeči a v cloudu. `check` = podívat se nejdřív do cloudu; jinak se
 * rovnou odešle a do cloudu se podívá, až když uložení neprojde. False = zůstalo nesrovnané.
 */
async function exchange(check: boolean, live: () => boolean): Promise<boolean> {
  refreshMeta();
  if (!check && meta.syncedAt && ((await send(meta.syncedAt, live)) || !live())) return true;
  // víc pokusů: mezi stažením a uložením může uložit jiné zařízení
  for (let i = 0; i < 3; i++) {
    const remote = await pullCollection();
    if (!live()) return false;
    refreshMeta();
    if (!remote) {
      if (await send(null, live)) return true;
      continue;
    }
    const known = sameTime(remote.updatedAt, meta.syncedAt);
    if (known && !meta.dirty) return true;
    if (!known && !meta.sent.some((at) => sameTime(remote.updatedAt, at))) {
      const remoteState = sanitize(remote.state);
      const action = firstSyncAction(getState(), remoteState);
      // sbírka z doby před účty: prázdná strana ustoupí bez ptaní
      const first = meta.owner === null;
      if (action === "same" || (first ? action === "download" : !meta.dirty)) {
        apply(remote, remoteState);
        return true;
      }
      if (!(first && action === "upload")) {
        // změnilo se na obou místech
        const choice = await askWhich(getState(), remoteState);
        if (!choice || !live()) return false;
        if (choice === "remote") {
          apply(remote, remoteState);
          return true;
        }
      }
    }
    if (await send(remote.updatedAt, live)) return true;
    if (!live()) return false;
  }
  return false;
}

let running: Promise<void> | null = null;
/** Zvýší se při změně přihlášeného hráče: rozběhnutá synchronizace toho předchozího už nic nezapíše. */
let epoch = 0;

function run(check: boolean): Promise<void> {
  const user = currentSession()?.userId;
  if (!user || accountReplaced()) return Promise.resolve();
  if (running) return running;
  const mine = epoch;
  const live = () => mine === epoch && currentSession()?.userId === user && !accountReplaced();
  setStatus("syncing");
  const job = exchange(check, live)
    .then((ok) => {
      if (live()) setStatus(ok ? "ok" : "error");
    })
    .catch((err) => {
      if (live()) failed(err);
    })
    .finally(() => {
      if (running === job) running = null;
      // změna, která přišla během odesílání
      if (!live() || status !== "ok" || !meta.dirty) return;
      if (document.hidden) void push();
      else schedulePush();
    });
  running = job;
  return job;
}

/** Odešle neodeslané změny. */
const push = () => run(false);

let pushTimer: ReturnType<typeof setTimeout> | undefined;
function schedulePush() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, PUSH_DELAY);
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

/** Při přihlášení, spuštění a návratu do aplikace: převezme novější verzi z jiného zařízení. */
export const syncNow = () => run(true);

/**
 * Před odhlášením: hned odešle neodeslané změny. Vrátí false, když se to nepovedlo
 * (bez připojení) – změny pak zůstanou jen v tomto prohlížeči do dalšího přihlášení.
 */
export async function flushSync(): Promise<boolean> {
  clearTimeout(pushTimer);
  // podruhé kvůli změně, která přišla během rozběhnutého odesílání
  for (let i = 0; i < 2 && meta.dirty; i++) await push();
  clearTimeout(pushTimer);
  return !meta.dirty;
}

/** Spustí synchronizaci (jednou při startu aplikace). */
export function initSync() {
  if (!cloudEnabled()) return;
  subscribe((external) => {
    if (applying) return;
    changes++;
    // změnu z jiného okna odešle to okno
    if (external || !currentSession()) return;
    unsent = true;
    refreshMeta();
    saveMeta();
    schedulePush();
  });
  const start = (userId: string) => (meta.owner && meta.owner !== userId ? switchUser() : syncNow());
  // reaguje jen na přihlášení jiného účtu / odhlášení (ne na obnovení tokenu či změnu hesla)
  let knownUser = currentSession()?.userId ?? null;
  onSessionChange((s) => {
    if ((s?.userId ?? null) === knownUser) return;
    knownUser = s?.userId ?? null;
    epoch++;
    running = null;
    refreshMeta();
    if (!s) {
      // odhlášení: sbírka zůstane schovaná v prohlížeči (patří dál odhlášenému hráči)
      clearTimeout(pushTimer);
      setStatus("off");
    } else start(s.userId);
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
  const user = currentSession();
  if (user) start(user.userId);
}
