import "./styles/index.css";
import { cloudEnabled, currentSession, onSessionChange } from "./cloud";
import { lang, t } from "./i18n";
import { persistStorage, shouldRemindBackup } from "./storage";
import { getState, stateSummary, storageFailed, subscribe, unopenedTotal } from "./store";
import { clear, h, toast } from "./ui/dom";
import { icon, type IconName } from "./ui/icons";
import { emptyState } from "./ui/parts";
import { changePlace, restorePlace } from "./ui/scroll";
import { setTheme } from "./ui/theme";
import { renderShop } from "./views/shop";
import { initSync } from "./sync";

const view = document.getElementById("view")!;
const packBadge = document.getElementById("pack-badge")!;

type Render = (root: HTMLElement, arg?: string) => void | Promise<void>;

/** Soubor obrazovky se nepovedlo stáhnout (výpadek sítě, nebo ho nové nasazení smazalo). */
class ScreenLoadError extends Error {}

/** Obrazovka ve vlastním souboru: při startu se stahuje jen obchod, ostatní až ve volné chvíli. */
const lazy = <M>(load: () => Promise<M>, pick: (module: M) => Render): Render & { load: () => Promise<M> } =>
  Object.assign(
    async (root: HTMLElement, arg?: string) => {
      const module = await load().catch((err) => {
        throw new ScreenLoadError(String(err));
      });
      // hráč mezitím přešel jinam: obrazovka by přebarvila tu novou
      if (root.isConnected) await pick(module)(root, arg);
    },
    { load },
  );

const renderLogin = lazy(() => import("./views/login"), (m) => m.renderLogin);
const screens = {
  open: lazy(() => import("./views/open"), (m) => m.renderOpen),
  album: lazy(() => import("./views/album"), (m) => m.renderAlbum),
  pick: lazy(() => import("./views/pick"), (m) => m.renderPick),
  trade: lazy(() => import("./views/trade"), (m) => m.renderTrade),
  stats: lazy(() => import("./views/stats"), (m) => m.renderStats),
  replay: lazy(() => import("./views/open"), (m) => m.renderReplay),
  showcase: lazy(() => import("./views/showcase"), (m) => m.renderShowcase),
  cards: lazy(() => import("./views/cards"), (m) => m.renderCards),
  scan: lazy(() => import("./views/scan"), (m) => m.renderScan),
  more: lazy(() => import("./views/settings"), (m) => m.renderSettings),
};
const routes: Record<string, Render> = { shop: renderShop, ...screens };

/** Po prvním vykreslení stáhne ostatní obrazovky, jednu po druhé, ať se pak otevírají hned. */
async function warmScreens() {
  for (const { load } of Object.values(screens)) {
    await new Promise<void>((done) => ("requestIdleCallback" in window ? requestIdleCallback(() => done(), { timeout: 3000 }) : setTimeout(done, 200)));
    await load().catch(() => undefined);
  }
}

const RELOADED_KEY = "booster-lab:screen-reloaded";
/** Soubor obrazovky chybí: nová stránka ze serveru zná nové soubory. Nejvýš jednou za minutu. */
function reloadForScreen(): boolean {
  try {
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(RELOADED_KEY) ?? 0) < 60_000) return false;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return false; // bez úložiště by se stránka mohla obnovovat dokola
  }
  location.reload();
  return true;
}

// Dva režimy aplikace: hra s balíčky a Moje karty (naskenované skutečné karty). Každý má
// své záložky; Více je společné. Režim se pamatuje a řídí se i otevřenou adresou.
type Mode = "packs" | "real";
const MODE_KEY = "pokemon-packs:mode";
const MODE_OF: Record<string, Mode> = { scan: "real", cards: "real", shop: "packs", open: "packs", album: "packs", pick: "packs", stats: "packs", replay: "packs", trade: "packs" };
const HOME: Record<Mode, string> = { packs: "shop", real: "cards" };
let mode: Mode = "packs";
try {
  if (localStorage.getItem(MODE_KEY) === "real") mode = "real";
} catch {
  // nevadí
}
function setMode(next: Mode) {
  mode = next;
  try {
    localStorage.setItem(MODE_KEY, next);
  } catch {
    // nevadí
  }
  document.body.dataset.mode = next;
  document.querySelectorAll<HTMLButtonElement>("#modes button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === next)));
}

/** Podstránky, které v navigaci patří pod jinou záložku. */
const TAB_OF: Record<string, string> = { pick: "shop", stats: "album", replay: "album", trade: "album" };

let renderId = 0;

/** Nový kontejner obrazovky (pomalé načítání předchozí obrazovky nepřepíše tu aktuální). */
function freshRoot(): HTMLElement {
  const root = h("div", { class: "view-root" });
  clear(view);
  view.append(root);
  window.scrollTo({ top: 0 });
  return root;
}

/** Bez přihlášení se do aplikace nejde (když jsou účty zapnuté). */
const locked = () => cloudEnabled() && !currentSession();

async function route(top = 0) {
  const id = ++renderId;
  document.body.classList.toggle("locked", locked());
  if (locked()) {
    setTheme();
    return draw(id, renderLogin);
  }
  const [first, arg] = location.hash.replace(/^#\/?/, "").split("/");
  // bez adresy (nebo s neznámou) se otevře domovská obrazovka režimu
  const name = routes[first] ? first : HOME[mode];
  const render = routes[name];
  if (MODE_OF[name]) setMode(MODE_OF[name]);
  // skener je přes celou obrazovku (bez horní lišty a záložek)
  document.body.classList.toggle("scanning", name === "scan");

  document.querySelectorAll<HTMLAnchorElement>(".tabbar a").forEach((a) => {
    // vitrína je v obou režimech, patří pod album toho, ve kterém hráč právě je
    const tab = name === "showcase" ? (mode === "real" ? "cards" : "album") : (TAB_OF[name] ?? name);
    const active = a.dataset.route === tab;
    a.classList.toggle("active", active);
    if (active) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });

  // regál, otevírání a přehrávání mají barvy sady hned; obchod, alba, směna a vitrína si je nastaví samy
  const replayed = name === "replay" ? getState().hallOfFame.find((r) => String(r.at) === arg)?.setId : undefined;
  setTheme(name === "pick" || name === "open" ? arg : replayed);

  await draw(id, render, arg, top);
}

/** Vykreslí obrazovku do nového kontejneru; chybu ukáže s tlačítkem na nový pokus. */
async function draw(id: number, render: Render, arg?: string, top = 0) {
  const root = freshRoot();
  try {
    const rendered = Promise.resolve(render(root, arg));
    restorePlace(top, rendered);
    await rendered;
  } catch (err) {
    if (id !== renderId) return;
    const missing = err instanceof ScreenLoadError;
    if (missing && reloadForScreen()) return;
    root.replaceChildren(
      emptyState(
        "sync",
        t.app.loadError,
        missing ? null : h("p", { class: "small" }, err instanceof Error ? err.message : String(err)),
        h("button", { class: "btn btn--primary", onclick: () => (missing ? location.reload() : route()) }, t.app.retry),
      ),
    );
  }
}

function updateBadge() {
  const n = unopenedTotal();
  packBadge.textContent = n > 99 ? "99+" : String(n);
  packBadge.classList.toggle("hidden", n === 0);
}

/**
 * Jakmile má hráč první karty, požádáme o trvalé úložiště, aby prohlížeč
 * sbírku při nedostatku místa nesmazal. Bez něj jednou za čas připomeneme zálohu.
 */
let storageChecked = false;
async function protectCollection() {
  if (storageChecked || stateSummary().cards === 0) return;
  storageChecked = true;
  const persisted = await persistStorage();
  if (!persisted && stateSummary().cards >= 50 && (await shouldRemindBackup())) {
    toast(t.app.backupTip);
  }
}

/**
 * Uložení se nepovedlo (plné úložiště, anonymní okno): hra běží dál, ale po zavření
 * stránky by se nové karty ztratily – proto výrazné varování s cestou k záloze.
 * Zavřené varování se znovu ukáže, až se ukládání spraví a pak zase selže.
 */
let storageWarningClosed = false;
function checkStorage() {
  const shown = document.querySelector(".storage-banner");
  if (!storageFailed()) {
    shown?.remove();
    storageWarningClosed = false;
    return;
  }
  if (shown || storageWarningClosed) return;
  const banner = h(
    "div",
    { class: "update-banner storage-banner", role: "alert" },
    h("span", null, t.app.storageFailed),
    h("a", { class: "btn btn--primary", href: "#/more" }, t.app.backup),
    h(
      "button",
      {
        class: "btn btn--ghost btn--icon",
        "aria-label": t.common.close,
        onclick: () => {
          storageWarningClosed = true;
          banner.remove();
        },
      },
      icon("close"),
    ),
  );
  banners.append(banner);
}

/**
 * Upozornění leží nad horní lištou a stránku posune, takže nic nezakrývá. Přilepené prvky pod
 * lištou potřebují znát jeho výšku.
 */
const banners = h("div", { class: "banners" });
new ResizeObserver(() => document.documentElement.style.setProperty("--banner-h", `${banners.offsetHeight}px`)).observe(banners);
document.body.prepend(banners);

/** Nová verze aplikace převzala řízení: nabídneme obnovení stránky. */
function showUpdateBanner() {
  if (document.querySelector(".update-banner")) return;
  const banner = h(
    "div",
    { class: "update-banner", role: "status" },
    h("span", null, t.app.newVersion),
    h("button", { class: "btn btn--primary", onclick: () => location.reload() }, t.app.reload),
    h("button", { class: "btn btn--ghost btn--icon", "aria-label": t.common.close, onclick: () => banner.remove() }, icon("close")),
  );
  banners.append(banner);
}

// Zoom je zakázaný: viewport a touch-action: pan-x pan-y (blokuje i sevření dvěma prsty).
// Safari na iPhonu a sevření na touchpadu (posílá wheel s ctrlKey) to ignorují, proto je
// blokujeme i tady. Klávesové Ctrl + / Ctrl − na počítači necháváme, to je vědomá volba.
document.addEventListener("gesturestart", (e) => e.preventDefault());
window.addEventListener(
  "wheel",
  (e) => {
    if (e.ctrlKey) e.preventDefault();
  },
  { passive: false },
);

// Pevné texty z index.html v jazyce aplikace.
document.documentElement.lang = lang;
document.querySelector('meta[name="description"]')?.setAttribute("content", t.app.description);
document.querySelector(".tabbar")?.setAttribute("aria-label", t.app.nav);
const TAB_ICON: Record<string, IconName> = { scan: "scan", cards: "cards", shop: "shop", open: "packs", album: "album", more: "more" };
const TAB_LABEL: Record<string, string> = {
  scan: t.app.tabs.scan,
  cards: t.app.tabs.cards,
  shop: t.app.tabs.shop,
  open: t.app.tabs.packs,
  album: t.app.tabs.album,
  more: t.app.tabs.more,
};
document.querySelectorAll<HTMLAnchorElement>(".tabbar a").forEach((a) => {
  const name = a.dataset.route ?? "";
  const label = a.querySelector(".tabbar__label");
  if (label && TAB_LABEL[name]) label.textContent = TAB_LABEL[name];
  if (TAB_ICON[name]) a.querySelector(".tabbar__icon")?.prepend(icon(TAB_ICON[name]));
});

setMode(mode);
document.getElementById("modes")?.setAttribute("aria-label", t.app.mode);
document.querySelectorAll<HTMLButtonElement>("#modes button").forEach((b) => {
  b.textContent = b.dataset.mode === "real" ? t.app.modes.real : t.app.modes.packs;
  b.addEventListener("click", () => {
    const next = b.dataset.mode as Mode;
    if (next === mode) return;
    setMode(next);
    location.hash = `#/${HOME[next]}`;
  });
});
document.querySelector<HTMLAnchorElement>(".brand")?.addEventListener("click", (e) => {
  // logo vede na domovskou obrazovku aktuálního režimu
  e.preventDefault();
  location.hash = `#/${HOME[mode]}`;
});

initSync();
// přihlášení / odhlášení přepne mezi přihlašovací obrazovkou a aplikací (obnovení tokenu ne)
let signedUser = currentSession()?.userId ?? null;
onSessionChange((s) => {
  if ((s?.userId ?? null) === signedUser) return;
  signedUser = s?.userId ?? null;
  route();
});
window.addEventListener("hashchange", () => route(changePlace()));
subscribe(updateBadge);
subscribe(protectCollection);
subscribe(checkStorage);
updateBadge();
protectCollection();
void route().finally(() => setTimeout(warmScreens, 1000));
// Aplikace naběhla: případné příští selhání načtení smí stránku zase jednou obnovit (index.html).
try {
  sessionStorage.removeItem("booster-lab:reloaded");
} catch {
  // nevadí
}

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    // Při úplně první instalaci service workeru nejde o novou verzi.
    let hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController) showUpdateBanner();
      hadController = true;
    });
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // Bez service workeru aplikace funguje dál, jen ne offline.
    });
  });
}
