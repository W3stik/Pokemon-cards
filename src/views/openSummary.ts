// Přehled otevřeného balíčku (nebo více balíčků naráz) jako zápis do seznamu sady: skóre a mapa
// s novými místy, nejlepší karta vedle svého čísla, nové a vzácné karty velké, ostatní malé.
import { cardNumber } from "../data";
import { t } from "../i18n";
import { rarityInfo, VARIANT_LABEL } from "../odds";
import { addPrice, type CardPrice, formatEur, formatUsd, type PriceTotal, sortValue, variantPrice } from "../prices";
import { collectionKey, getState } from "../store";
import type { Card, PulledCard, SetInfo } from "../types";
import { clear, h, prefersReducedMotion, whenIdle } from "../ui/dom";
import { cardEl } from "../ui/holo";
import { num, numberSlot, openButton, rarityMark, score, segment, setMap } from "../ui/kit";
import { unlockAudio } from "../ui/sfx";
import { openCardModal } from "./cardModal";
import { type Origins, playFinale, reuseImages } from "./openFinale";

export interface SummaryContext {
  stage: HTMLElement;
  controls: HTMLElement;
  set: SetInfo;
  /** Karty sady v pořadí seznamu. */
  list: Card[];
  /** Přehrávání god packu ze Síně slávy: karty se do sbírky nepřidávají. */
  replay: boolean;
  /** Kolik balíčků sady ještě zbývá. */
  left(): number;
  /** Další balíček (nebo znovu přehrát). */
  next(): void;
  setKeys(handler: (e: KeyboardEvent) => boolean): void;
}

export interface Opened {
  cards: PulledCard[];
  /** Klíče sbírky, které hráč dosud neměl. */
  fresh: Set<string>;
  packs: number;
  godPacks: number;
  /** Ceny, pokud už jsou stažené; jinak je přehled doplní, až dorazí. */
  prices: Record<string, CardPrice> | null;
  loading: Promise<Record<string, CardPrice>>;
  /** Odkud karty přiletí (prázdné po otevření bez animace). */
  origins: Origins;
}

/** Stejné karty ve stejném provedení pohromadě. */
interface Entry {
  pulled: PulledCard;
  key: string;
  count: number;
  fresh: boolean;
  hit: boolean;
  rank: number;
  /** Pořadí v seznamu sady (od 0). */
  at: number;
}

/** Kolik čísel se protočí, než se pás zastaví, a výška jednoho řádku (stejná je v summary.css). */
const REEL_ROWS = 9;
const REEL_ROW = 40;

/** Vykreslí přehled a přehraje zápis karet. Slib se splní, až je všechno na místě. */
export function showSummary(ctx: SummaryContext, opened: Opened): Promise<void> {
  const { cards, fresh, packs, godPacks, origins } = opened;
  let prices = opened.prices ?? {};
  clear(ctx.stage);
  clear(ctx.controls);

  const position = new Map(ctx.list.map((card, i) => [card.id, i]));
  const groups = new Map<string, Entry>();
  for (const pulled of cards) {
    const key = collectionKey(pulled.card.id, pulled.variant);
    const group = groups.get(key);
    const info = rarityInfo(pulled.card.rarity);
    if (group) group.count++;
    else groups.set(key, { pulled, key, count: 1, fresh: fresh.has(key), hit: info.hit, rank: info.rank, at: position.get(pulled.card.id) ?? 0 });
  }
  const price = ({ pulled }: Entry) => variantPrice(prices[pulled.card.id], pulled.variant);
  const priceText = (e: Entry) => {
    const p = price(e);
    return p.eur !== undefined ? formatEur(p.eur) : p.usd !== undefined ? formatUsd(p.usd) : "";
  };
  const entries = [...groups.values()];
  // Nejlepší karta: nejvzácnější, při shodě nejdražší, pak nová. Ceny, které dorazí později, ji už
  // nemění: zápis do seznamu stojí na ní a výměna by ho přerušila.
  const best = entries.reduce((a, b) => (b.rank - a.rank || sortValue(price(b)) - sortValue(price(a)) || Number(b.fresh) - Number(a.fresh)) > 0 ? b : a);
  // Jeden balíček v pořadí seznamu, víc balíčků od nejvzácnější karty.
  const others = entries.filter((e) => e !== best).sort((a, b) => (packs > 1 ? b.rank - a.rank : 0) || a.at - b.at);
  const rare = others.filter((e) => e.hit);

  // --- Co hráč z karty má: cena a počet se čtou jednou, ceny se doplňují do hotových prvků ---
  const owned = new Map<string, number>();
  for (const [key, count] of Object.entries(getState().collection)) {
    const id = key.slice(0, key.lastIndexOf("|"));
    owned.set(id, (owned.get(id) ?? 0) + count);
  }
  const copies = (e: Entry) => {
    if (packs > 1) return e.count > 1 ? t.summary.times(e.count) : "";
    const n = owned.get(e.pulled.card.id) ?? 0;
    return n ? t.kit.copies(n) : "";
  };
  const priceEls = new Map<HTMLElement, Entry>();
  const priceEl = (e: Entry, cls: string) => {
    const el = h("b", { class: cls }, priceText(e));
    priceEls.set(el, e);
    return el;
  };
  const variantName = (e: Entry) => (e.pulled.variant === "normal" ? "" : VARIANT_LABEL[e.pulled.variant]);
  const words = (...parts: (string | false)[]) => parts.filter(Boolean).join(", ");
  const button = (e: Entry, cls: string, ...children: Node[]) => {
    const { card } = e.pulled;
    const label = words(cardNumber(card), card.name, card.rarity, variantName(e), copies(e), e.fresh && t.kit.fresh);
    return h("button", { class: cls, type: "button", "data-key": e.key, "aria-label": label, onclick: () => openCardModal(card, ctx.set) }, ...children);
  };

  /** Nová nebo vzácná karta: velká, pod ní číslo ve výrazné barvě. */
  const place = (e: Entry) => {
    const { card, variant } = e.pulled;
    return button(
      e,
      `tile summary__place${e.fresh ? " tile--new" : ""}`,
      h("span", { class: "summary__spot" }, cardEl(card, variant)),
      h("span", { class: "tile__row" }, num(cardNumber(card)), rarityMark(card.rarity)),
      h("span", { class: "tile__sub" }, h("span", null, words(e.fresh && t.kit.fresh, (!e.fresh || packs > 1) && copies(e))), priceEl(e, "tile__price")),
      ...(variantName(e) ? [h("span", { class: "tile__sub" }, variantName(e))] : []),
    );
  };
  /** Karta, kterou hráč už měl: jen horní část s obrázkem a jménem. */
  const line = (e: Entry) =>
    button(
      e,
      "summary__known",
      h("span", { class: "summary__pic" }, cardEl(e.pulled.card, e.pulled.variant)),
      h("span", { class: "summary__count" }, h("b", null, cardNumber(e.pulled.card)), h("span", null, copies(e))),
    );
  const isPlace = (e: Entry) => e.fresh || e.hit;

  const grid = h("div", { class: "summary__cards" });
  const fill = (list: Entry[]) => {
    const large = list.filter(isPlace);
    // na počítači dostane pár velkých karet víc místa
    grid.classList.toggle("summary__cards--few", large.length <= 3 && list.length <= 12);
    grid.replaceChildren(...large.map(place), ...list.filter((e) => !isPlace(e)).map(line));
  };
  // Víc balíčků: nejdřív jen vzácné karty; když kromě té nejlepší žádná není, rovnou všechny.
  const hitsOnly = packs > 1 && rare.length > 0;
  fill(hitsOnly ? rare : others);
  const hitCount = entries.reduce((n, e) => n + (e.hit ? e.count : 0), 0);
  const filter = hitsOnly
    ? segment(
        t.summary.shown,
        [
          { value: "rare", label: t.summary.rare(hitCount) },
          { value: "all", label: t.summary.all(cards.length) },
        ],
        "rare",
        (value) => fill(value === "rare" ? rare : others),
      )
    : null;

  // --- Skóre a mapa: „nové místo“ je karta, kterou hráč neměl v žádném provedení --------------
  const newPlaces = (list: Entry[]) => {
    const places: number[] = [];
    for (const e of list) {
      const n = e.at + 1;
      if (!e.fresh || places.includes(n)) continue;
      // jiné provedení karty, kterou už měl, nové místo není
      const known = Object.keys(VARIANT_LABEL).some((v) => {
        const key = collectionKey(e.pulled.card.id, v as PulledCard["variant"]);
        return key in getState().collection && !fresh.has(key);
      });
      if (!known) places.push(n);
    }
    return places;
  };
  const shownPlaces = new Set(hitsOnly ? rare : others);
  const order = newPlaces([best, ...others.filter((e) => shownPlaces.has(e) && isPlace(e)), ...others.filter((e) => !shownPlaces.has(e) && e.fresh)]);
  const freshPlaces = new Set(order);
  const have = new Set(ctx.list.flatMap((card, i) => (owned.has(card.id) && !freshPlaces.has(i + 1) ? [i + 1] : [])));
  const total = score(have.size + order.length, ctx.set.total);
  const figure = total.querySelector(".num")!;
  const map = setMap(ctx.set, { owned: have, fresh: freshPlaces });

  // --- Hodnota -----------------------------------------------------------------------------------
  const eur = h("b", { class: "t-fig summary__value" }, "…");
  // řádek drží místo, ať se přehled neposune, až ceny dorazí
  const usd = h("span", null, "\u00a0");
  const showPrices = () => {
    const sum: PriceTotal = {};
    for (const pulled of cards) addPrice(sum, variantPrice(prices[pulled.card.id], pulled.variant));
    eur.textContent = sum.eur !== undefined ? formatEur(sum.eur) : sum.usd !== undefined ? formatUsd(sum.usd) : "";
    usd.textContent = sum.eur === undefined && sum.usd === undefined ? t.prices.unavailable : sum.eur !== undefined && sum.usd !== undefined ? `TCGplayer ${formatUsd(sum.usd)}` : "";
    for (const [el, e] of priceEls) el.textContent = priceText(e);
    // místo pro cenu se drží, jen dokud může přijít
    bestPrice.hidden = !bestPrice.textContent;
  };

  // --- Nejlepší karta a pás s čísly sousedů --------------------------------------------------
  const { card, variant } = best.pulled;
  const around = (i: number) => {
    const other = ctx.list[i];
    // za koncem seznamu je v pásu prázdno
    if (!other) return h("div", { class: "reel__row" });
    const mine = owned.has(other.id);
    return h("div", { class: `reel__row${mine ? " is-owned" : ""}` }, num(cardNumber(other)), rarityMark(other.rarity, mine));
  };
  const hit = h("div", { class: `reel__row reel__hit${best.fresh ? " is-new" : ""}` }, num(cardNumber(card)));
  // Točí se od nižších čísel, na začátku seznamu od vyšších.
  const down = best.at < REEL_ROWS;
  const rows = down
    ? [around(best.at - 1), hit, ...Array.from({ length: REEL_ROWS }, (_, i) => around(best.at + 1 + i))]
    : [...Array.from({ length: REEL_ROWS }, (_, i) => around(best.at - REEL_ROWS + i)), hit, around(best.at + 1)];
  const reel = h("div", { class: `reel__band${down ? " reel__band--down" : ""}` }, ...rows);
  const bestPrice = priceEl(best, "t-fig");
  if (!opened.prices) bestPrice.textContent = "…";
  const note = words(best.fresh && t.kit.fresh, variantName(best), (!best.fresh || packs > 1) && copies(best));
  const about = h(
    "div",
    { class: "summary__about" },
    h("h2", null, card.name),
    h("p", null, rarityMark(card.rarity), " ", card.rarity),
    h("p", { class: "summary__worth" }, bestPrice, note ? h("span", null, note) : null),
  );
  const bestCard = button(best, "summary__best-card", cardEl(card, variant));

  const title = godPacks ? (packs > 1 ? t.summary.godInPacks(godPacks) : t.summary.godPack) : null;
  const news = fresh.size ? h("em", null, t.summary.fresh(fresh.size)) : t.summary.nothingNew;
  const root = h(
    "div",
    { class: `summary${packs > 1 ? " summary--many" : ""}` },
    h(
      "div",
      { class: "summary__lead" },
      title ? h("p", { class: "t-hero summary__god" }, title) : null,
      h(
        "div",
        { class: "summary__head" },
        total,
        h(
          "div",
          { class: "summary__facts" },
          eur,
          usd,
          ...(packs > 1
            ? [h("span", null, t.summary.packs(packs, cards.length)), h("span", null, news)]
            : [h("span", null, t.common.cards(cards.length), ctx.replay ? "" : ", ", ctx.replay ? null : news)]),
        ),
      ),
      map.el,
      ctx.replay ? h("p", { class: "t-note" }, t.summary.replayNote) : null,
      h("section", { class: "summary__best" }, h("div", null, h("div", { class: "reel", "aria-hidden": "true" }, reel), about), bestCard),
    ),
    h("div", { class: "summary__rest" }, filter, grid),
  );
  reuseImages(root, origins);
  if (opened.prices) showPrices();
  ctx.stage.append(root);

  let skip = () => false;
  const next = () => {
    unlockAudio();
    ctx.next();
  };
  ctx.setKeys((e) => {
    if (e.key !== "Enter" && e.key !== " ") return false;
    // první stisk jen dokončí rozehraný zápis
    if (skip()) return true;
    if (e.key !== "Enter" || ctx.left() === 0) return false;
    next();
    return true;
  });
  ctx.controls.className = "action-bar";
  ctx.controls.append(
    ctx.replay
      ? h("button", { class: "btn btn--primary", onclick: next }, t.summary.replayAgain)
      : ctx.left() > 0
        ? openButton({ label: t.kit.openNext, note: t.kit.left(ctx.left()), onopen: next }).el
        : h("a", { class: "btn btn--primary", href: `#/shop/${ctx.set.id}` }, t.summary.getMorePacks),
    ctx.replay
      ? h("a", { class: "btn", href: "#/stats" }, t.common.backToHall)
      : h("a", { class: "btn", href: `#/album/${ctx.set.id}` }, t.common.toAlbum),
  );

  if (!opened.prices) {
    void opened.loading.then((loaded) => {
      prices = loaded;
      showPrices();
    });
  }

  // tlačítka otevírání jsou pod balíčkem: po klepnutí na ně by přehled začínal pod horní lištou
  const toTop = () => {
    if (scrollY > 0) window.scrollTo({ top: 0 });
  };
  if (prefersReducedMotion()) {
    toTop();
    ctx.stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    void sharpen(bestCard, card);
    return Promise.resolve();
  }

  const drops = [...grid.querySelectorAll<HTMLElement>(".summary__place")];
  // Prázdná místa s čísly pod kartami, které teprve dopadnou (jen pro karty, které jsou nové).
  const byKey = new Map(entries.map((e) => [e.key, e]));
  drops.slice(0, 12).forEach((el) => {
    const e = byKey.get(el.dataset.key!)!;
    if (e.fresh) el.querySelector(".summary__spot")!.prepend(numberSlot(cardNumber(e.pulled.card)));
  });
  toTop();
  const finale = playFinale(
    {
      root,
      reel,
      from: down ? -REEL_ROW * (REEL_ROWS - 1) : REEL_ROW * (REEL_ROWS - 1),
      hit: hit.firstElementChild as HTMLElement,
      about,
      best: bestCard,
      drops,
      known: [...grid.querySelectorAll<HTMLElement>(".summary__known")],
      write: (landed, of) => {
        // Jeden balíček: každá karta zapíše své místo. Víc balíčků: místa přibývají po dílech.
        const n = landed >= of ? order.length : Math.min(order.length, packs > 1 ? Math.round((order.length * landed) / of) : newPlaces([best, ...others.filter(isPlace)].slice(0, landed)).length);
        const done = order.slice(0, n);
        figure.textContent = String(have.size + n);
        map.update({ owned: have, fresh: new Set(done) });
      },
    },
    origins,
  );
  skip = finale.skip;
  return finale.done.then(() => {
    root.querySelectorAll(".summary__spot > .slot").forEach((slot) => slot.remove());
    return sharpen(bestCard, card);
  });
}

let warmed = false;

/**
 * Připraví písmo přehledu, dokud je klid. Každá šířka a tučnost Archiva je pro prohlížeč nové písmo
 * a poprvé ho zdrží: bez přípravy to na pomalém telefonu natáhlo první snímek přehledu o třetinu.
 */
export function warmSummary() {
  if (warmed) return;
  warmed = true;
  void document.fonts.ready.then(() =>
    whenIdle(() => {
      const numbers = () => ["7", "47", "470", "GG47", "GG047"].map((n) => num(n));
      const text = (cls: string) => h("b", { class: cls }, "nová 1,20 €");
      const sample = h(
        "div",
        { class: "summary", "aria-hidden": "true", style: "position:absolute;top:0;width:100%;height:0;overflow:hidden;contain:strict;visibility:hidden" },
        h("div", { class: "summary__head" }, score(470, 470), h("div", { class: "summary__facts" }, text("t-fig summary__value"), h("span", null, "10 karet", h("em", null, "4 nové")))),
        h(
          "div",
          { class: "summary__best" },
          h(
            "div",
            null,
            h("div", { class: "reel__row" }, ...numbers()),
            h("div", { class: "reel__row reel__hit" }, num("470")),
            h("div", { class: "summary__about" }, h("h2", null, "Pikachu"), h("p", null, "Rare"), h("p", { class: "summary__worth" }, text("t-fig"))),
          ),
        ),
        h("div", { class: "tile" }, numberSlot("470"), h("span", { class: "tile__row" }, ...numbers()), h("span", { class: "tile__sub" }, "nová", text("tile__price"))),
        h("div", { class: "summary__count" }, h("b", null, "470"), h("span", null, "2 ks")),
      );
      document.body.append(sample);
      void sample.offsetHeight;
      sample.remove();
    }),
  );
}

/** Velká karta je z malého obrázku měkká: vymění se za velký, až je připravený. */
async function sharpen(place: HTMLElement, card: Card) {
  const img = place.querySelector<HTMLImageElement>(".pcard__img");
  if (!img) return;
  const large = new Image();
  large.className = img.className;
  large.alt = img.alt;
  large.draggable = false;
  large.src = card.imgLarge;
  await large.decode().then(
    () => img.replaceWith(large),
    () => undefined,
  );
}
