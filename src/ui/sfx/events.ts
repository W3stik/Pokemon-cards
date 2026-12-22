// Který hotový zvuk patří ke které události.
import { pickVariant, type Player } from "./player";
import { CHARGE_FADE } from "./voices";

/** Kolik různých nahrávek má odhození, roztržení a trhání prstem. */
export const VARIANTS = { swipe: 8, tear: 3, rip: 10 } as const;

const last: Record<keyof typeof VARIANTS, number> = { swipe: -1, tear: -1, rip: -1 };
const variant = (kind: keyof typeof VARIANTS) => `${kind}${(last[kind] = pickVariant(VARIANTS[kind], last[kind]))}`;
const around = (value: number, spread: number) => value * (1 + (Math.random() * 2 - 1) * spread);

/** Po jakém kousku šířky balíčku zapraská fólie. */
const RIP_STEP = 1 / 16;

/** Zapraskat teď? Zbytek dráhy se přenese; rychlý tah nepřidá víc než jedno zapraskání. */
export function ripStep(carry: number, delta: number): { play: boolean; carry: number } {
  const sum = carry + Math.min(1, Math.max(0, delta));
  return sum < RIP_STEP ? { play: false, carry: sum } : { play: true, carry: sum % RIP_STEP };
}
let ripCarry = RIP_STEP;

export const EVENTS = {
  tear(p: Player) {
    // příští balíček zapraská hned s prvním pohybem
    ripCarry = RIP_STEP;
    p.play(variant("tear"), "foil");
  },
  rip(p: Player, delta: number) {
    const r = ripStep(ripCarry, delta);
    ripCarry = r.carry;
    // rychlejší tah praská hlasitěji
    if (r.play) p.play(variant("rip"), "rip", { gain: around(Math.min(1, 0.55 + delta * 8), 0.15), rate: around(1, 0.06) });
  },
  deal: (p: Player) => p.play("deal", "card"),
  swipe: (p: Player, dir: number) => p.play(variant("swipe"), "card", { gain: around(1, 0.12), rate: around(1, 0.04), pan: dir * 0.35 }),
  flip: (p: Player) => p.play("flip", "card"),
  /** Napětí končí přesně v okamžiku odhalení, kratší nabití tedy hraje jen jeho závěr. */
  charge(p: Player, tier: number, ms: number) {
    if (tier >= 1) p.play(`swell${Math.min(4, tier)}`, "music", { tail: ms / 1000, fade: CHARGE_FADE });
  },
  hit: (p: Player, tier: number) => p.play(`hit${tier}`, "music"),
  god: (p: Player) => p.play("god", "music"),
  pick: (p: Player) => p.play("pick", "card"),
  added: (p: Player) => p.play("added", "card"),
};
