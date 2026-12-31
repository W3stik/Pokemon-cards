import { loadSets } from "../data";
import { locale, t, tx } from "../i18n";
import { oddsTable, packProfile, packSize } from "../odds";
import { addPacks, getState, subscribe } from "../store";
import type { SetInfo } from "../types";
import { h, toast } from "../ui/dom";
import { openModal } from "../ui/modal";
import { eraSection, groupBySeries } from "../ui/eras";
import { buttonGroup, hasMark, openButton, ownedCounts, packPocket, progress, rarityMark, score } from "../ui/kit";
import { formatDate, packThumb } from "../ui/pack";
import { packRow } from "../ui/packRow";
import { setStyle, setTheme } from "../ui/theme";

const pct = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 });
const oneIn = (p: number) => (p >= 0.5 ? t.odds.almostEvery : `1 : ${Math.round(1 / p).toLocaleString(locale)}`);

/** Značky rarit z řádku šancí („Hyper Rare / Mega Hyper Rare“); řádek bez rarity (reverse, god pack) nemá žádnou. */
const oddsMarks = (label: string) =>
  label
    .split(" / ")
    .filter(hasMark)
    .map((rarity) => {
      const mark = rarityMark(rarity);
      mark.setAttribute("aria-hidden", "true");
      return mark;
    });

export function showOdds(set: SetInfo) {
  const profile = packProfile(set.id);
  const content = h(
    "div",
    { class: "odds" },
    h("h2", { class: "t-hero" }, t.odds.title(set.name)),
    h("p", null, profile.basis ? t.odds.basisIntro[profile.basis] : t.odds.intro),
    h(
      "table",
      { class: "odds__table" },
      h("thead", null, h("tr", null, h("th", null, t.odds.rarity), h("th", null, profile.basis ? t.odds.basisChance : t.odds.chance), h("th", null, t.odds.perPack))),
      h(
        "tbody",
        null,
        ...oddsTable(profile).map((r) =>
          h("tr", null, h("td", null, h("div", { class: "odds__rarity" }, h("span", { class: "odds__marks" }, ...oddsMarks(r.label)), r.label)), h("td", null, oneIn(r.p)), h("td", null, pct.format(r.p))),
        ),
      ),
    ),
    profile.note ? h("p", null, tx(profile.note)) : null,
    h("h2", null, t.odds.composition(packSize(profile))),
    h("ul", { class: "odds__slots" }, ...profile.slots.map((s) => h("li", null, h("b", null, `${s.count}×`), " ", h("span", null, s.label)))),
    profile.sources.length
      ? h(
          "div",
          { class: "odds__sources" },
          h("h2", null, t.odds.sources),
          h(
            "ul",
            null,
            ...profile.sources.map((s) => h("li", null, h("a", { href: s.url, target: "_blank", rel: "noopener" }, s.label))),
          ),
        )
      : null,
  );
  openModal(content, "modal__box--wide themed", setStyle(set.id));
}

/** Datum vydání a počet karet sady. */
export const setFacts = (set: SetInfo) => `${formatDate(set.releaseDate)}, ${t.common.cards(set.total)}`;

/** Od této šířky je nabídka sady vedle seznamu, jinak v okně nad ním (stejně v shop.css). */
const wide = matchMedia("(min-width: 900px)");

/** Část obrazovky, která se překreslí, když se změní počet balíčků. */
type Refresh = () => void;

/** Obsah sbírky z jedné sady: skóre a čára. Bez karet je skóre ztlumené, ať v seznamu vynikne, co hráč opravdu sbírá. */
function collected(set: SetInfo, owned: number) {
  const points = score(owned, set.total);
  points.classList.toggle("score--none", owned === 0);
  return { score: points, bar: owned ? progress(owned, set.total) : null };
}

/** Sada, kterou hráč naposledy vybral: po návratu do obchodu zůstane nahoře, po spuštění je tam nejnovější. */
let lastShown: string | undefined;

/**
 * Nabídka jedné sady: co z ní mám, balíčky zdarma a velké tlačítko na ty, co mám doma.
 * V okně nad seznamem má i obal (`withPack`), nahoře v obchodě je nad ní řada balíčků.
 */
function offer(set: SetInfo, owned: number, withPack: boolean): { el: HTMLElement; refresh: Refresh } {
  const mine = collected(set, owned);
  const take = (count: number, label: string, full: string) =>
    h(
      "button",
      {
        class: "btn",
        type: "button",
        "aria-label": `${full}, ${set.name}`,
        onclick: () => {
          addPacks(set.id, count);
          toast(t.shop.added(count, set.name));
        },
      },
      label,
    );
  const open = openButton({ label: t.kit.openPack, onopen: () => (location.hash = `#/open/${set.id}`) });
  // Prázdné místo je stejně vysoké jako tlačítko, takže první balíček nic neposune.
  const none = h("p", { class: "offer__none" }, t.kit.noneAtHome);
  const refresh = () => {
    const packs = getState().packs[set.id] ?? 0;
    open.update(t.kit.openPack, t.kit.atHome(packs));
    open.el.hidden = packs === 0;
    none.hidden = packs > 0;
  };
  refresh();
  const box = packProfile(set.id).box !== false;
  const el = h(
    "section",
    { class: withPack ? "offer" : "offer offer--row", "aria-label": set.name },
    // stejná cesta jako „1 z regálu“ pod ním, klávesnice a čtečka ji nepotřebují dvakrát
    withPack ? h("a", { class: "offer__pack", href: `#/pick/${set.id}`, tabindex: "-1", "aria-hidden": "true" }, packThumb(set)) : null,
    h(
      "div",
      { class: "offer__about" },
      h("h2", { class: "t-hero" }, set.name),
      h("p", { class: "t-note" }, setFacts(set)),
      mine.score,
      // v řadě balíčků má místo i prázdná čára, ať se tlačítka při listování nehýbou
      mine.bar ?? (withPack ? null : progress(0, set.total)),
    ),
    h(
      "div",
      { class: "offer__label" },
      h("p", null, t.shop.takeFree),
      h("button", { class: "link", type: "button", onclick: () => showOdds(set) }, t.shop.odds),
    ),
    buttonGroup(
      t.shop.takeFree,
      h("a", { class: "btn", href: `#/pick/${set.id}` }, t.shop.fromShelf),
      take(10, "10", t.shop.tenPacks),
      box ? take(36, "Box 36", t.shop.boosterBox) : take(36, "36", t.shop.packs36),
    ),
    h("div", { class: "offer__open" }, open.el, none),
  );
  return { el, refresh };
}

/** Řádek seznamu sad: obal, jméno, skóre s čárou. Obal sady, ze které jsou doma balíčky, je v kapse a otevře se klepnutím. */
function setRow(set: SetInfo, owned: number, show: (set: SetInfo) => void): { el: HTMLElement; refresh: Refresh } {
  const mine = collected(set, owned);
  const pocket = packPocket({
    pack: [packThumb(set)],
    label: "",
    onopen: () => (getState().packs[set.id] ? (location.hash = `#/open/${set.id}`) : show(set)),
  });
  const home = h("p", { class: "set-row__home" });
  const refresh = () => {
    const packs = getState().packs[set.id] ?? 0;
    pocket.update(packs ? t.kit.open : "");
    pocket.el.setAttribute("aria-label", `${t.kit.openPack}, ${set.name}, ${t.kit.atHome(packs)}`);
    home.textContent = t.kit.atHome(packs);
    home.hidden = packs === 0;
  };
  refresh();
  const el = h(
    "li",
    { class: "set-row", "data-set": set.id },
    h("div", { class: "set-row__pack" }, pocket.el),
    h("div", { class: "set-row__name" }, h("h3", null, set.name), mine.score),
    h("button", { class: "btn", type: "button", "aria-label": `${t.shop.take}, ${set.name}`, onclick: () => show(set) }, t.shop.take),
    mine.bar,
    home,
  );
  return { el, refresh };
}

/** `setId` = sada, jejíž nabídka se má ukázat (`#/shop/:setId`, z otevírání, když balíčky dojdou). */
export async function renderShop(root: HTMLElement, setId?: string) {
  const sets = await loadSets();
  const packs = getState().packs;
  const counts = ownedCounts(sets);
  const refreshers = new Set<Refresh>();
  const [newest, ...rest] = sets; // sady jsou od nejnovější

  // Nabídka: nejnovější sada, ta z adresy, nebo ta, na kterou hráč dolistoval (na počítači i ta ze seznamu).
  const place = h("div");
  let current: Refresh | undefined;
  const asked = sets.find((s) => s.id === (setId ?? lastShown)) ?? newest;
  let shown = asked;
  const showOffer = (set: SetInfo) => {
    const next = offer(set, counts.get(set.id) ?? 0, false);
    if (current) refreshers.delete(current);
    refreshers.add((current = next.refresh));
    place.replaceChildren(next.el);
    setTheme(set.id);
    shown = set;
    lastShown = set.id;
    for (const row of root.querySelectorAll<HTMLElement>(".set-row")) row.classList.toggle("is-shown", row.dataset.set === set.id);
  };
  const show = (set: SetInfo) => {
    if (wide.matches) {
      showOffer(set);
      return carousel.show(set);
    }
    const { el, refresh } = offer(set, counts.get(set.id) ?? 0, true);
    refreshers.add(refresh);
    openModal(el, "modal__box--offer themed", setStyle(set.id));
  };
  const carousel = packRow(sets, asked, { href: (set) => `#/pick/${set.id}`, onpick: showOffer });
  showOffer(asked);

  const row = (set: SetInfo) => {
    const { el, refresh } = setRow(set, counts.get(set.id) ?? 0, show);
    refreshers.add(refresh);
    el.classList.toggle("set-row--newest", set === newest);
    el.classList.toggle("is-shown", set === shown);
    return el;
  };
  root.classList.add("shop");
  root.append(
    h("h1", { class: "visually-hidden" }, t.shop.title),
    h("div", { class: "shop__offer" }, carousel.el, place),
    h(
      "div",
      { class: "shop__sets" },
      // sady podle éry; otevřená je nejnovější, další se rozbalí klepnutím
      ...groupBySeries(rest, (s) => s.series).map(({ series, items }, i) => {
        const unopened = items.reduce((n, s) => n + (packs[s.id] ?? 0), 0);
        const listed = i === 0 ? [newest, ...items] : items;
        return eraSection({
          view: "shop",
          series,
          meta: [t.common.sets(items.length), unopened && t.shop.unopenedInEra(unopened)].filter(Boolean).join(", "),
          defaultOpen: i === 0,
          build: () => h("ul", { class: "set-list" }, ...listed.map(row)),
        });
      }),
    ),
  );
  const stop = subscribe(() => {
    if (!root.isConnected) return stop();
    refreshers.forEach((refresh) => refresh());
  });
}
