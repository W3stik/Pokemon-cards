// Místo na stránce při návratu: Zpět (prohlížeč, Android) i šipka zpět v aplikaci vrátí hráče tam,
// kde obrazovku opustil. Nově otevřená obrazovka (záložka, odkaz) začíná nahoře.

/** Kde byl hráč na které adrese naposledy. */
const places = new Map<string, number>();
let current = location.hash;
let viaBackLink = false;
let stop: (() => void) | undefined;

// Prohlížeč by místo vracel dřív, než se obrazovka načte, a na staré výšce stránky.
history.scrollRestoration = "manual";

/** Označí záznam historie, na kterém hráč už byl. */
const mark = () => history.replaceState({ ...(history.state ?? {}), seen: true }, "");
mark();

document.addEventListener(
  "click",
  (e) => {
    const link = e.target instanceof Element && e.target.closest("a");
    viaBackLink = Boolean(link && link.matches(".back, .title-row__back, [data-back]"));
  },
  true,
);

/**
 * Volá se při změně adresy, dokud je na stránce ještě stará obrazovka. Vrátí místo, na které se má
 * nová obrazovka posunout (0 = začátek).
 */
export function changePlace(): number {
  stop?.();
  places.set(current, window.scrollY);
  current = location.hash;
  // záznam historie, na kterém už hráč byl, má značku; nový ji teprve dostane
  const returning = viaBackLink || Boolean(history.state?.seen);
  viaBackLink = false;
  mark();
  return returning ? (places.get(current) ?? 0) : 0;
}

/**
 * Posune stránku na místo, jakmile je na to dost vysoká (karty se načítají postupně), nejpozději
 * po vykreslení obrazovky. Když hráč mezitím začne posouvat sám, nechá ho být.
 */
export function restorePlace(top: number, rendered: Promise<unknown>) {
  if (top <= 0) return;
  let done = false;
  const inputs = ["wheel", "touchstart", "pointerdown", "keydown"];
  const finish = () => {
    done = true;
    inputs.forEach((name) => window.removeEventListener(name, finish));
  };
  stop = finish;
  inputs.forEach((name) => window.addEventListener(name, finish, { passive: true }));
  const tryScroll = (last: boolean) => {
    if (done || (!last && document.documentElement.scrollHeight - window.innerHeight < top)) return;
    finish();
    window.scrollTo({ top, behavior: "instant" });
  };
  const frame = () => {
    tryScroll(false);
    if (!done) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  void rendered.finally(() => tryScroll(true));
}
