// Hlídání počtu znějících zvuků. Kdo rychle odhází deset karet, nesmí slyšet deset zvuků
// přes sebe: každá skupina má strop a nejstarší zvuk se při překročení krátce ztlumí.

/** Skupiny, které si navzájem neberou místo. Hudba je jedna: nová fráze tu starou vystřídá. */
export type VoiceGroup = "music" | "foil" | "rip" | "card";

export const LIMITS: Record<VoiceGroup, number> = { music: 1, foil: 2, rip: 6, card: 4 };
/** Za jak dlouho (s) se vytlačený zvuk ztlumí; hudba pomaleji, ať nezmizí jako useknutá. */
export const FADE: Record<VoiceGroup, number> = { music: 0.18, foil: 0.05, rip: 0.02, card: 0.03 };
/**
 * Nabití ustoupí rychleji než dohrávající fráze: klepnutím jde uťaté kdykoli uprostřed
 * a odhalení musí začít čistě.
 */
export const CHARGE_FADE = 0.04;

export interface Span {
  group: VoiceGroup;
  start: number;
  /** Konec suchého zvuku; dozvuk místnosti se nepočítá. */
  end: number;
  /** Už se ztlumuje: místo nezabírá a podruhé se tlumit nesmí (hlasitost by poskočila zpět). */
  stopped?: boolean;
}

/** Které ze znějících zvuků ztlumit, aby se v čase `t` vešel další zvuk skupiny (nejstarší první). */
export function toStop<T extends Span>(active: readonly T[], group: VoiceGroup, t: number): T[] {
  const same = active.filter((v) => v.group === group && !v.stopped && v.end > t).sort((a, b) => a.start - b.start);
  return same.slice(0, Math.max(0, same.length - LIMITS[group] + 1));
}
