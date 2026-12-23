// Načítání cen skutečných karet pro jednu obrazovku. Dotazy, jejich počet naráz a mezipaměť řeší
// cardInfo.ts; tady se jen počítá, kolik karet je hotových a kolik se jich nepovedlo.
import { cardInfo, isFresh } from "../../scan/cardInfo";

export interface PriceProgress {
  done: number;
  total: number;
  /** Karty bez čerstvého údaje, i když se na ně aplikace zeptala. */
  failed: number;
  /** Nejstarší cena, která se kvůli tomu ukazuje (ms). */
  oldest?: number;
}

/** `onchange` přichází po dávkách, ať se obrazovka nepočítá znovu po každé kartě. */
export function priceLoader(alive: () => boolean, onchange: (progress: PriceProgress) => void) {
  /** Hotové karty: null = v pořádku, číslo = stáří údaje, undefined = žádný údaj. */
  const settled = new Map<string, number | null | undefined>();
  const asked = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const progress = (): PriceProgress => {
    const failed = [...settled.values()].filter((at) => at !== null);
    const known = failed.filter((at) => at !== undefined) as number[];
    return { done: settled.size, total: asked.size, failed: failed.length, ...(known.length ? { oldest: Math.min(...known) } : {}) };
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(() => alive() && onchange(progress()), settled.size === asked.size ? 0 : 160);
  };
  const load = (ids: Iterable<string>) => {
    for (const id of ids) {
      if (asked.has(id)) continue;
      asked.add(id);
      void cardInfo(id).then((info) => {
        settled.set(id, isFresh(info) ? null : info?.at);
        later();
      });
    }
  };
  /** Zeptá se znovu na karty, které se nepovedly. */
  const retry = () => {
    const again = [...settled].filter(([, at]) => at !== null).map(([id]) => id);
    for (const id of again) {
      settled.delete(id);
      asked.delete(id);
    }
    load(again);
    onchange(progress());
  };
  return { load, retry, progress };
}
