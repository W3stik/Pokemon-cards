import { loadSets } from "../data";
import { locale, t, tx } from "../i18n";
import { oddsTable, packProfile, packSize } from "../odds";
import { addPacks, getState } from "../store";
import type { SetInfo } from "../types";
import { h, toast } from "../ui/dom";
import { openModal } from "../ui/modal";
import { eraSection, groupBySeries } from "../ui/eras";
import { icon } from "../ui/icons";
import { formatDate, formatMonth, packThumb } from "../ui/pack";
import { setStyle, setTheme } from "../ui/theme";

const pct = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 });
const oneIn = (p: number) => (p >= 0.5 ? t.odds.almostEvery : `1 : ${Math.round(1 / p).toLocaleString(locale)}`);

export function showOdds(set: SetInfo) {
  const profile = packProfile(set.id);
  const rows = oddsTable(profile);
  const content = h(
    "div",
    { class: "odds" },
    h("h2", null, t.odds.title(set.name)),
    h("p", { class: "muted" }, profile.basis ? t.odds.basisIntro[profile.basis] : t.odds.intro),
    h(
      "table",
      { class: "odds__table" },
      h("thead", null, h("tr", null, h("th", null, t.odds.rarity), h("th", null, profile.basis ? t.odds.basisChance : t.odds.chance), h("th", null, t.odds.perPack))),
      h(
        "tbody",
        null,
        ...rows.map((r) => h("tr", null, h("td", null, r.label), h("td", null, oneIn(r.p)), h("td", null, pct.format(r.p)))),
      ),
    ),
    h("h3", null, t.odds.composition(packSize(profile))),
    h(
      "ol",
      { class: "odds__slots" },
      ...profile.slots.map((s) => h("li", null, s.count > 1 ? `${s.count}× ${s.label}` : s.label)),
    ),
    profile.note ? h("p", { class: "odds__note" }, tx(profile.note)) : null,
    profile.sources.length
      ? h(
          "div",
          { class: "odds__sources" },
          h("h3", null, t.odds.sources),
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
export const setFacts = (set: SetInfo) => `${formatDate(set.releaseDate)} · ${t.common.cards(set.total)}`;

/**
 * Dlaždice sady v jejích barvách. Hlavní je obal (vede na regál), na něm počet neotevřených
 * s rovnou cestou k otevření; pod ním jeden balíček z regálu a hromadné balíčky naslepo.
 * `featured` = velká dlaždice nejnovější sady nahoře v obchodě.
 */
function setTile(set: SetInfo, featured = false): HTMLElement {
  const openBtn = h("a", { class: "shop-tile__open", href: `#/open/${set.id}` });
  const refresh = () => {
    const owned = getState().packs[set.id] ?? 0;
    openBtn.textContent = t.shop.openCount(owned);
    openBtn.classList.toggle("hidden", owned === 0);
  };
  refresh();
  const take = (count: number, label: string, full: string) =>
    h(
      "button",
      {
        class: "btn",
        "aria-label": `${full}, ${set.name}`,
        onclick: () => {
          addPacks(set.id, count);
          refresh();
          toast(t.shop.added(count, set.name));
        },
      },
      label,
    );
  const odds = () => showOdds(set);

  return h(
    "article",
    { class: `shop-tile themed${featured ? " shop-tile--featured" : ""}`, style: setStyle(set.id) },
    h(
      "div",
      { class: "shop-tile__art" },
      // stejná cesta jako „1 balíček“ pod ním, klávesnice a čtečka ji nepotřebují dvakrát
      h("a", { class: "shop-tile__pack", href: `#/pick/${set.id}`, tabindex: "-1", "aria-hidden": "true" }, packThumb(set)),
      openBtn,
      featured ? null : h("button", { class: "btn btn--icon btn--ghost shop-tile__odds", "aria-label": t.shop.odds, title: t.shop.odds, onclick: odds }, icon("info")),
    ),
    h(
      "div",
      { class: "shop-tile__body" },
      featured ? h("span", { class: "shop-tile__new" }, t.shop.newest) : null,
      h("h2", null, set.name),
      h("p", { class: "muted" }, featured ? setFacts(set) : formatMonth(set.releaseDate)),
      h(
        "div",
        { class: "shop-tile__buy" },
        h("a", { class: `btn ${featured ? "btn--primary" : "btn--tonal"}`, href: `#/pick/${set.id}` }, t.shop.onePack),
        take(10, "+10", t.shop.tenPacks),
        packProfile(set.id).box === false ? take(36, "+36", t.shop.packs36) : take(36, "Box 36", t.shop.boosterBox),
      ),
      featured ? h("button", { class: "btn btn--ghost shop-tile__odds-link", onclick: odds }, icon("info"), t.shop.odds) : null,
    ),
  );
}

export async function renderShop(root: HTMLElement) {
  const sets = await loadSets();
  const packs = getState().packs;
  // sady jsou od nejnovější: ta má velkou dlaždici a obchod nosí její barvy
  const [newest, ...rest] = sets;
  setTheme(newest.id);
  root.append(
    h("section", { class: "view-head" }, h("h1", null, t.shop.title), h("p", { class: "muted" }, t.shop.intro)),
    setTile(newest, true),
    // Ostatní sady podle éry; otevřená je nejnovější, další se rozbalí klepnutím.
    ...groupBySeries(rest, (s) => s.series).map(({ series, items }, i) => {
      const unopened = items.reduce((n, s) => n + (packs[s.id] ?? 0), 0);
      return eraSection({
        view: "shop",
        series,
        meta: t.common.sets(items.length) + (unopened ? t.shop.unopenedInEra(unopened) : ""),
        defaultOpen: i === 0,
        build: () => h("div", { class: "shop-grid" }, ...items.map((s) => setTile(s))),
      });
    }),
  );
}
