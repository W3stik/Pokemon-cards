// Svolení k náklonu telefonu. iPhone ho dává jen na žádost z klepnutí; ostatní zařízení se neptají.

const KEY = "pokemon-packs:motion";
type Ask = () => Promise<"granted" | "denied">;

let asked = false;

/**
 * Jednou za návštěvu požádá o náklon; volá se přímo z klepnutí. Odmítnutí si pamatuje a znovu se
 * neptá. Povolené zařízení se systém podruhé neptá, žádost ale potřebuje při každém načtení.
 */
export function askForMotion() {
  if (asked) return;
  asked = true;
  const ask = (globalThis.DeviceOrientationEvent as unknown as { requestPermission?: Ask } | undefined)?.requestPermission;
  if (typeof ask !== "function") return;
  try {
    if (localStorage.getItem(KEY) === "denied") return;
  } catch {
    // bez úložiště se jen nezapamatuje odpověď
  }
  ask().then(
    (answer) => {
      if (answer !== "denied") return;
      try {
        localStorage.setItem(KEY, "denied");
      } catch {
        // viz výš
      }
    },
    // žádost nepřišla z klepnutí nebo ji prohlížeč nezná: karta funguje i bez náklonu
    () => undefined,
  );
}
