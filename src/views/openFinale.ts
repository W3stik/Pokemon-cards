// Zápis karet do seznamu: číslo nejlepší karty se protočí přes sousedy a zastaví, karta dosedne
// vedle něj, ostatní nové karty spadnou na svá místa, skóre s nimi doběhne a v mapě sady se
// rozsvítí jejich dílky. Karty letí odtud, kde je hráč v balíku nechal (poslední leží uprostřed,
// odhozené čekají za okrajem); po otevření bez animace dopadnou shora.
// Přehled (openSummary.ts) je hned vykreslený v konečném stavu, tady se jen rozehraje. Hýbe se
// pouze transform a opacity, takže pohyb nezdržuje hlavní vlákno ani na pomalém telefonu.
import { collectionKey } from "../store";
import type { PulledCard } from "../types";
import { EASE } from "../ui/motion";
import { undim } from "../ui/reveal";

// Časy v ms od chvíle, kdy se přehled objeví.
const REEL_MS = 760;
/** Číslo doběhlo a karta dosedá vedle něj. */
const LAND_AT = 640;
/** První z ostatních nových karet se pustí na své místo, další po nejvýš STEP_MS. */
const DROPS_AT = 800;
const STEP_MS = 130;
/** Do téhle doby musí být puštěné všechny. */
const DROPS_MS = 780;
const DROP_MS = 400;
/** Kdy po puštění karta opravdu leží (pohyb na konci dobíhá). */
const TOUCH_MS = 230;
/** Víc karet naráz nejde sledovat, zbytek (otevření celého boxu) už leží na místě. */
const MAX_DROPS = 12;
/** Rozjeté klepání z balíku nesmí okamžik hned přeskočit. */
const GUARD_MS = 320;

interface Origin {
  /** Střed karty na obrazovce a její šířka. */
  x: number;
  y: number;
  width: number;
  rot: number;
  /** Už dekódovaný obrázek z balíku: v dlaždici by karta letěla prázdná, než ho prohlížeč připraví. */
  img?: HTMLImageElement;
  /** Karta, kterou měl hráč právě před sebou. */
  last: boolean;
}

/** Kde byly karty balíku podle klíče sbírky (`data-key` v přehledu). */
export type Origins = Map<string, Origin>;

/** Natočení karty z její matice (stupně). */
function angle(el: HTMLElement): number {
  const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  return (Math.atan2(m.b, m.a) * 180) / Math.PI;
}

/** Zapamatuje si, kde karty balíku jsou, než je přehled nahradí. */
export function gatherPile(stage: HTMLElement, cards: PulledCard[]): Origins {
  const origins: Origins = new Map();
  undim(stage);
  const pile = stage.querySelector<HTMLElement>(".pile");
  if (!pile) return origins;
  const home = pile.getBoundingClientRect();
  const width = home.width;
  const items = [...pile.querySelectorAll<HTMLElement>(".pile__item")];
  const current = items.findIndex((item) => item.classList.contains("is-current"));
  items.forEach((item, i) => {
    const key = collectionKey(cards[i].card.id, cards[i].variant);
    // stejné karty mají v přehledu jedno místo: přiletí na něj ta naposledy odhalená
    if (origins.has(key) && i > current) return;
    const img = item.querySelector<HTMLImageElement>(".pcard__img") ?? undefined;
    const last = i === current;
    const side = Number(item.dataset.side ?? 0);
    // odhozená karta čeká za okrajem obrazovky, neodhozená (přeskočení) na balíku
    if (side !== 0 && !item.classList.contains("is-fan")) {
      origins.set(key, { x: innerWidth / 2 + side * (innerWidth / 2 + width * 0.6), y: home.top + home.height * 0.45, width: width * 0.8, rot: side * 24, img, last });
      return;
    }
    const r = item.getBoundingClientRect();
    const rot = angle(item);
    // ohraničení natočené karty je širší než karta
    const rad = (Math.abs(rot) * Math.PI) / 180;
    origins.set(key, { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width / (Math.cos(rad) + Math.sin(rad) * (88 / 63)), rot, img, last });
  });
  return origins;
}

export interface FinaleParts {
  /** Celý přehled; po dobu okamžiku má třídu `is-playing`. */
  root: HTMLElement;
  /** Pás s čísly: v klidu ukazuje číslo nejlepší karty, `from` je posun, ze kterého se roztočí (px). */
  reel: HTMLElement;
  from: number;
  /** Číslo nejlepší karty v pásu. */
  hit: HTMLElement;
  /** Prvky, které se objeví, až karta dosedne (jméno, cena). */
  about: HTMLElement;
  best: HTMLElement;
  /** Místa nových a vzácných karet, v pořadí, v jakém dopadnou. */
  drops: HTMLElement[];
  /** Karty, které hráč už měl. */
  known: HTMLElement[];
  /** Dopadlo `landed` karet z `of`: skóre a mapa sady to mají ukázat. */
  write: (landed: number, of: number) => void;
}

/** Obrázky z balíku přejdou do přehledu (dělá se vždy, i bez pohybu). */
export function reuseImages(root: HTMLElement, origins: Origins) {
  for (const place of root.querySelectorAll<HTMLElement>("[data-key]")) {
    const img = origins.get(place.dataset.key!)?.img;
    if (img) place.querySelector(".pcard__img")?.replaceWith(img);
  }
}

/**
 * Přehraje zápis do seznamu. Vrací slib, který se splní, až je hotovo, a `skip`, které všechno
 * hned dokončí (klepnutí, klávesa, odchod na další balíček).
 */
export function playFinale(parts: FinaleParts, origins: Origins): { done: Promise<void>; skip: () => boolean } {
  const { root, reel, from, hit, about, best, drops, known, write } = parts;
  const animations: Animation[] = [];
  const timers: ReturnType<typeof setTimeout>[] = [];
  const play = (el: Element, frames: Keyframe[], duration: number, delay = 0, easing: string = EASE.out) => {
    const a = el.animate(frames, { duration, delay, easing, fill: "backwards" });
    animations.push(a);
    return a;
  };
  const appear = (el: Element, duration: number, delay = 0) => play(el, [{ opacity: 0 }, { opacity: 1 }], duration, delay, "ease-out");

  // nejdřív změřit, pak měnit
  // Měří se místo, ne karta v něm: karta je stejně široká, ale uvnitř `content-visibility` by si
  // každé čtení vynutilo vlastní layout (na pomalém telefonu desítky ms před prvním snímkem).
  const seen = (place: HTMLElement) => {
    const { left, top, width } = place.getBoundingClientRect();
    return { place, card: place.querySelector<HTMLElement>(".pcard")!, box: new DOMRect(left, top, width, (width * 88) / 63) };
  };
  const visible = ({ box }: { box: DOMRect }) => box.top < innerHeight && box.bottom > 0;
  const target = seen(best);
  const falling = drops.map(seen).filter(visible).slice(0, MAX_DROPS);
  const flying = known.map(seen).filter(visible).slice(0, MAX_DROPS);

  /** Poloha, ze které karta vyráží; bez balíku kousek nad svým místem. */
  const start = ({ place, box }: ReturnType<typeof seen>, fall: Keyframe): Keyframe => {
    const o = origins.get(place.dataset.key!);
    if (!o) return fall;
    const dx = o.x - box.left - box.width / 2;
    const dy = o.y - box.top - box.height / 2;
    return { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(${o.rot.toFixed(1)}deg) scale(${(o.width / box.width).toFixed(3)})` };
  };

  root.classList.add("is-playing");

  // Pás s čísly a karta jsou jeden pohyb: karta je nad svým místem ve chvíli, kdy číslo zastaví.
  play(reel, [{ transform: `translateY(${from}px)` }, { transform: "none" }], REEL_MS, 0, "cubic-bezier(0.3, 0.62, 0.25, 1)");
  play(hit, [{ transform: "scale(0.42)", opacity: 0.55 }, { transform: "none", opacity: 1 }], 280, LAND_AT - 40, EASE.spring);
  const held = origins.get(best.dataset.key!);
  best.classList.add("is-landing");
  if (held) {
    play(
      target.card,
      [
        { ...start(target, {}), easing: "cubic-bezier(0.45, 0.05, 0.35, 1)" },
        { transform: "translate(0, -12px) scale(1.07)", offset: 0.78, easing: "cubic-bezier(0.5, 0, 0.7, 0.4)" },
        { transform: "none" },
      ],
      LAND_AT + 140,
      0,
      "linear",
    );
  } else {
    play(target.card, [{ transform: "translateY(-38px) rotate(3deg) scale(1.14)", opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: "none", opacity: 1 }], 340, LAND_AT - 200);
  }
  appear(about, 220, LAND_AT + 120);

  // Karty, které už hráč měl, se jen vrátí ze stran, zatímco se čísla točí.
  flying.forEach((it, i) => {
    it.place.classList.add("is-landing");
    const o = origins.get(it.place.dataset.key!);
    if (o?.last) {
      // tuhle kartu měl hráč celou před sebou: ořízne se na řádek seznamu, až dosedne
      it.place.classList.add("is-last");
      const crop = it.card.animate([{ clipPath: "inset(0)" }, { clipPath: "inset(0 0 48.9% 0)" }], { duration: 140, delay: 480, fill: "both" });
      animations.push(crop);
    }
    play(it.card, [start(it, { transform: "translateY(12px)", opacity: 0 }), { transform: "none", opacity: 1 }], 480, o?.last ? 0 : 60 + i * 28);
    const label = it.place.lastElementChild;
    if (label) appear(label, 160, 420 + i * 28);
  });

  // Ostatní nové karty dopadnou jedna po druhé na své číslo.
  const step = Math.min(STEP_MS, DROPS_MS / Math.max(1, falling.length));
  falling.forEach((it, i) => {
    it.place.classList.add("is-landing");
    const at = DROPS_AT + i * step;
    play(it.card, [start(it, { transform: "translateY(-34px) rotate(3deg) scale(1.14)", opacity: 0 }), { opacity: 1, offset: 0.35 }, { transform: "none", opacity: 1 }], DROP_MS, at);
    for (const label of it.place.querySelectorAll(".tile__row, .tile__sub")) appear(label, 150, at + TOUCH_MS);
  });

  // Skóre a mapa: s nejlepší kartou první zápis, pak s každou dopadlou další.
  const of = falling.length + 1;
  write(0, of);
  timers.push(setTimeout(() => write(1, of), LAND_AT + 60));
  falling.forEach((_, i) => timers.push(setTimeout(() => write(i + 2, of), DROPS_AT + i * step + TOUCH_MS)));
  const total = Math.max(LAND_AT + 360, falling.length ? DROPS_AT + (falling.length - 1) * step + DROP_MS : 0);

  let finish!: () => void;
  const done = new Promise<void>((resolve) => (finish = resolve));
  const begun = performance.now();
  let playing = true;
  const end = () => {
    if (!playing) return;
    playing = false;
    timers.forEach(clearTimeout);
    animations.forEach((a) => a.cancel());
    root.classList.remove("is-playing");
    root.querySelectorAll(".is-landing").forEach((el) => el.classList.remove("is-landing", "is-last"));
    write(of, of);
    finish();
  };
  timers.push(setTimeout(end, total));
  const skip = () => {
    if (!playing) return false;
    if (performance.now() - begun > GUARD_MS) end();
    return true;
  };
  // Klepnutí kamkoli do přehledu okamžik přeskočí; detail karty otevře až další.
  let swallow = false;
  root.addEventListener("pointerdown", () => (swallow = skip()), { capture: true });
  root.addEventListener(
    "click",
    (e) => {
      if (!swallow) return;
      swallow = false;
      e.stopPropagation();
    },
    { capture: true },
  );
  return { done, skip };
}
