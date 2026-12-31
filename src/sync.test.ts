// Synchronizace proti podvrženému cloudu v paměti: žádná cesta nesmí tiše přepsat karty
// z jiného zařízení. Každé „okno“ má vlastní kopii modulů, okna jednoho prohlížeče sdílejí úložiště.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const STATE = "pokemon-packs:state:v1";
type Packs = Record<string, number>;
interface Row {
  state: { version: number; collection: object; packs: Packs };
  updated_at: string;
}

/** Supabase v rozsahu, který aplikace používá (podmíněný zápis vyhodnocuje „databáze“). */
class Server {
  rows: Record<string, Row> = {};
  writes = 0;
  offline = false;
  /** Zápis projde, ale odpověď počká. */
  hold: Promise<void> | null = null;

  fetch = async (url: string, init: { method?: string; body?: string; headers: Record<string, string> }) => {
    const reply = (status: number, body: unknown) => ({ ok: status < 400, status, statusText: "", json: async () => structuredClone(body) });
    if (this.offline) throw new TypeError("offline");
    if (url.includes("/auth/v1/logout")) return reply(204, null);
    if (url.includes("/auth/v1/token")) {
      const id = JSON.parse(init.body!).email.split("@")[0];
      return reply(200, { access_token: `T-${id}`, refresh_token: "R", expires_in: 3600, user: { id } });
    }
    const user = init.headers.Authorization.replace("Bearer T-", "");
    const row = this.rows[user];
    if (init.method === "POST" || init.method === "PATCH") {
      const body = JSON.parse(init.body!);
      if (init.method === "POST" && row) return reply(409, { code: "23505" });
      const base = new URL(url).searchParams.get("updated_at")?.replace("eq.", "");
      if (init.method === "PATCH" && (!row || Date.parse(row.updated_at) !== Date.parse(base!))) return reply(200, []);
      this.save(user, body.state.packs, body.updated_at);
      this.writes++;
      const hold = this.hold;
      this.hold = null;
      if (hold) await hold;
      return reply(init.method === "POST" ? 201 : 200, [{}]);
    }
    return reply(200, row ? [row] : []);
  };

  save(user: string, packs: Packs, at = new Date(Date.now() + 7).toISOString()) {
    this.rows[user] = { state: { ...(this.rows[user]?.state ?? { version: 1, collection: {} }), packs }, updated_at: at.replace("Z", "+00:00") };
  }
}

class Browser {
  data = new Map<string, string>();
  windows: { win: { alive: boolean; fire(type: string, e?: unknown): void } }[] = [];
  fullFor: string | null = null;
}

let server: Server;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

async function openWindow(browser: Browser) {
  vi.resetModules();
  const handlers: Record<string, ((e: unknown) => void)[]> = {};
  const addEventListener = (type: string, fn: (e: unknown) => void) => void (handlers[type] ??= []).push(fn);
  const dialogs: { choose(which: "remote" | "local"): void; dismiss(): void }[] = [];
  const doc = { hidden: false, addEventListener };
  const win = {
    alive: true,
    reloaded: false,
    dialogs,
    fire: (type: string, e: unknown = {}) => handlers[type]?.forEach((fn) => fn(e)),
    hide(hidden: boolean) {
      vi.stubGlobal("document", doc);
      doc.hidden = hidden;
      win.fire("visibilitychange");
    },
  };
  // globální objekty jsou společné, tak událost dostane i okno, které změnu udělalo (ve skutečnosti ne)
  const changed = (key: string) => queueMicrotask(() => browser.windows.forEach(({ win: w }) => w.alive && w.fire("storage", { key })));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => browser.data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (!win.alive) return;
      if (k === browser.fullFor) throw new Error("QuotaExceededError");
      if (browser.data.get(k) === v) return;
      browser.data.set(k, v);
      changed(k);
    },
    removeItem: (k: string) => void (browser.data.delete(k), changed(k)),
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", { addEventListener });
  vi.stubGlobal("location", { reload: () => (win.reloaded = true) });
  vi.stubGlobal("fetch", (url: string, init: never) => (win.alive ? server.fetch(url, init) : new Promise(() => {})));
  vi.doMock("./cloudConfig", () => ({ SUPABASE_URL: "https://test.supabase.co", SUPABASE_ANON_KEY: "anon", ACCOUNT_EMAIL_DOMAIN: "d.test" }));
  vi.doMock("./ui/dom", () => ({ h: (_tag: string, props: unknown, ...children: unknown[]) => ({ props, children }) }));
  vi.doMock("./ui/modal", () => ({
    openModal: (el: { children: { children: { props: { onclick(): void } }[] }[] }, _class: string, _style: unknown, onclose: () => void) => {
      const [remote, local] = el.children[2].children;
      dialogs.push({ choose: (which) => (which === "remote" ? remote : local).props.onclick(), dismiss: onclose });
      return onclose;
    },
  }));
  const cloud = await import("./cloud");
  const store = await import("./store");
  const sync = await import("./sync");
  const opened = { ...win, win, cloud, store, sync, packs: () => store.getState().packs };
  browser.windows.push(opened);
  sync.initSync();
  await tick();
  return opened;
}

async function signedIn(browser = new Browser(), user = "ann") {
  const w = await openWindow(browser);
  if (!w.cloud.currentSession()) await w.cloud.signIn(user, "x");
  await tick();
  return w;
}
/** Zavře okno uprostřed práce: nic dalšího neuloží ani neodešle. */
const kill = (browser: Browser) => browser.windows.splice(0).forEach((w) => (w.win.alive = false));
const cloudPacks = (user = "ann") => server.rows[user]?.state.packs;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T10:00:00Z"));
  server = new Server();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("jiné zařízení mezitím uložilo svou verzi", () => {
  it("po připojení se nic nepřepíše a hráč vybere", async () => {
    const w = await signedIn();
    w.store.addPacks("me1", 1);
    await tick(4000);
    server.offline = true;
    w.store.addPacks("me1", 1);
    await tick(4000);
    server.save("ann", { me1: 1, me3: 36 });
    server.offline = false;
    w.win.fire("online");
    await tick(10000);
    expect(cloudPacks()).toEqual({ me1: 1, me3: 36 });
    expect(w.dialogs).toHaveLength(1);
    w.dialogs[0].choose("remote");
    await tick(5000);
    expect(w.packs()).toEqual({ me1: 1, me3: 36 });
    expect(w.sync.syncStatus().status).toBe("ok");
  });

  it("okno, které zůstalo otevřené, ho taky nepřepíše; volba zařízení platí", async () => {
    const w = await signedIn();
    w.store.addPacks("me1", 1);
    await tick(4000);
    server.save("ann", { me3: 36 });
    w.store.addPacks("me2", 1);
    await tick(4000);
    expect(cloudPacks()).toEqual({ me3: 36 });
    w.dialogs[0].choose("local");
    await tick();
    expect(cloudPacks()).toEqual({ me1: 1, me2: 1 });
  });

  it("dokud hráč nevybere, nic se neodešle; zavřené okno se zeptá znovu", async () => {
    const w = await signedIn();
    w.store.addPacks("me1", 1);
    await tick(4000);
    server.save("ann", { me3: 36 });
    w.store.addPacks("me1", 1);
    await tick(4000);
    w.win.hide(true);
    w.win.hide(false);
    await tick(10000);
    expect(w.dialogs).toHaveLength(1);
    w.dialogs[0].dismiss();
    await tick();
    expect(cloudPacks()).toEqual({ me3: 36 });
    w.win.hide(false);
    await tick();
    expect(w.dialogs).toHaveLength(2);
    w.dialogs[1].choose("remote");
    await tick();
    expect(w.packs()).toEqual({ me3: 36 });
  });

  it("beze změn tady se novější verze převezme bez ptaní", async () => {
    const w = await signedIn();
    w.store.addPacks("me1", 1);
    await tick(4000);
    server.save("ann", { me3: 36 });
    w.win.hide(false);
    await tick();
    expect(w.packs()).toEqual({ me3: 36 });
    expect(w.dialogs).toHaveLength(0);
  });
});

describe("jedno zařízení", () => {
  it("změna během odesílání se odešle taky", async () => {
    const w = await signedIn();
    w.store.addPacks("me1", 1);
    let release!: () => void;
    server.hold = new Promise((resolve) => (release = resolve));
    await tick(4000);
    w.store.addPacks("me2", 7);
    await tick(5000);
    release();
    await tick(4000);
    expect(cloudPacks()).toEqual({ me1: 1, me2: 7 });
    expect(await w.sync.flushSync()).toBe(true);
  });

  it("stránka zavřená při odesílání se po spuštění neptá, i když se sbírka ještě změnila", async () => {
    const browser = new Browser();
    const w = await signedIn(browser);
    w.store.addPacks("me1", 1);
    await tick(4000);
    w.store.addPacks("me1", 1);
    server.hold = new Promise(() => {});
    await tick(4000);
    w.store.addPacks("me1", 1);
    kill(browser);
    const again = await signedIn(browser);
    await tick();
    expect(again.dialogs).toHaveLength(0);
    expect(cloudPacks()).toEqual({ me1: 3 });
  });

  it("plné úložiště: po novém spuštění se stáhne novější verze z cloudu", async () => {
    const browser = new Browser();
    const w = await signedIn(browser);
    w.store.addPacks("me1", 1);
    await tick(4000);
    browser.fullFor = STATE;
    w.store.addPacks("me2", 30);
    await tick(4000);
    kill(browser);
    browser.fullFor = null;
    const again = await signedIn(browser);
    expect(again.packs()).toEqual({ me1: 1, me2: 30 });
    expect(again.dialogs).toHaveLength(0);
  });

  it("sbírka z doby před účty se bez ptaní nenahradí, ani když hráč okno zavře", async () => {
    const browser = new Browser();
    browser.data.set(STATE, JSON.stringify({ version: 1, collection: { "me1-1|normal": 500 } }));
    server.save("ann", { me5: 2 });
    const w = await signedIn(browser);
    w.dialogs[0].dismiss();
    await tick();
    w.win.hide(false);
    await tick();
    expect(w.dialogs).toHaveLength(2);
    expect(w.store.totalCount("me1-1")).toBe(500);
    expect(cloudPacks()).toEqual({ me5: 2 });
  });
});

describe("dvě okna jednoho prohlížeče", () => {
  it("změnu odešle jen okno, ve kterém vznikla, a nikdo se neptá", async () => {
    const browser = new Browser();
    const a = await signedIn(browser);
    a.store.addPacks("me1", 1);
    await tick(4000);
    const b = await signedIn(browser);
    server.writes = 0;
    for (const w of [a, b, a]) {
      w.store.addPacks("me1", 1);
      await tick(4500);
    }
    expect(server.writes).toBe(3);
    expect(cloudPacks()).toEqual({ me1: 4 });
    expect([...a.dialogs, ...b.dialogs]).toHaveLength(0);
  });

  it("přihlášení jiného hráče ve druhém okně nepřepíše sbírku toho prvního", async () => {
    const browser = new Browser();
    const a = await signedIn(browser);
    a.store.addPacks("me1", 9);
    await tick(4000);
    const b = await signedIn(browser);
    server.save("bob", { me5: 2 });
    await a.cloud.signOut();
    await a.cloud.signIn("bob", "x");
    await tick(10000);
    expect(b.win.reloaded).toBe(true);
    expect(a.packs()).toEqual({ me5: 2 });
    expect(cloudPacks("ann")).toEqual({ me1: 9 });
    expect(cloudPacks("bob")).toEqual({ me5: 2 });
  });
});
