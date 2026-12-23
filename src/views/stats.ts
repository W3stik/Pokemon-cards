// Statistiky: nejdřív věta, jak na tom hráč se štěstím je, pod ní počty podle vzácnosti
// (výpočet v luck.ts) a Síň slávy (natrvalo uložené god packy).
import { cardNumber, loadCards, loadSets, setIdOfCard } from "../data";
import { locale, t } from "../i18n";
import { deviation, type LuckRow, luckRows, luckSummary, tooEarly, USUAL } from "../luck";
import { packProfile, rarityInfo } from "../odds";
import { addPrice, loadSetPrices, type PriceTotal, variantPrice } from "../prices";
import { addToHall, getState, type PullRecord } from "../store";
import type { Card, SetInfo, Variant } from "../types";
import { h } from "../ui/dom";
import { cardEl } from "../ui/holo";
import { num, pricePair, rarityMark, segment, tearStrip } from "../ui/kit";
import { packThumb } from "../ui/pack";
import { backLink, emptyState } from "../ui/parts";
import { setStyle } from "../ui/theme";
import { openCardModal } from "./cardModal";

const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
const decimals = (digits: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits });
const [whole, tenths, hundredths] = [0, 1, 2].map(decimals);
/** Očekávaný počet: čím menší, tím víc desetinných míst (0,04 místo 0). */
const expectedText = (v: number) => (v >= 10 ? whole : v >= 0.1 ? tenths : hundredths).format(v);

async function cardsById(setIds: string[]): Promise<Map<string, Card>> {
  const map = new Map<string, Card>();
  for (const cards of await Promise.all(setIds.map((id) => loadCards(id)))) for (const c of cards) map.set(c.id, c);
  return map;
}

// --- Měřák štěstí -------------------------------------------------------------

/**
 * Místo v podkladu je obvyklé rozmezí, karta leží tam, kam se hráč trefil: v něm, vlevo (míň)
 * nebo vpravo (víc). Vodorovně je velikost odchylky, proto jsou řádky srovnatelné bez ohledu
 * na to, jestli se čekaly tři karty, nebo tři sta.
 */
function gauge(actual: number, expected: number): HTMLElement {
  const d = deviation(actual, expected);
  // okraj se nikdy nedosáhne: i obří štěstí má kam růst
  const place = (v: number) => 50 + (50 * v) / (Math.abs(v) + 2);
  const label = d >= USUAL ? t.stats.gaugeMore : d <= -USUAL ? t.stats.gaugeLess : t.stats.gaugeUsual;
  return h(
    "span",
    { class: "gauge", role: "img", "aria-label": label, style: `--from: ${place(-USUAL).toFixed(1)}%; --at: ${place(d).toFixed(1)}%` },
    h("i"),
  );
}

const luckCount = (actual: number, expected: number) =>
  h("span", { class: "luck__count" }, h("span", { class: "luck__have" }, actual), " ", h("span", { class: "t-note" }, t.stats.expected(expectedText(expected))));

const luckRow = (r: LuckRow, measured: boolean) =>
  h(
    "li",
    { class: "luck__row" },
    rarityMark(r.rarity, r.actual > 0),
    h("span", { class: "luck__rarity" }, r.rarity),
    luckCount(r.actual, r.expected),
    measured ? gauge(r.actual, r.expected) : null,
  );

function luckSection(sets: SetInfo[], cards: Map<string, Card>): HTMLElement {
  const opened = getState().opened;
  const openedSets = sets.filter((s) => opened[s.id]);
  const verdict = h("p", { class: "luck__verdict t-hero", role: "status" });
  const total = h("div", { class: "luck__total" });
  const list = h("ul", { class: "luck__rows" });
  // rarity, u kterých počty zatím nic neříkají: stranou a bez měření
  const early = h("ul", { class: "luck__rows luck__rows--early" });
  const earlyHead = h("h3", null, t.stats.early);
  const note = h("p", { class: "t-note luck__note" });
  const detail = h("div", { class: "luck__detail" }, h("h2", null, t.stats.luckTitle), list, earlyHead, early, note);
  const select = h(
    "select",
    { "aria-label": t.stats.setFilter },
    h("option", { value: "" }, t.stats.allSets),
    ...openedSets.map((s) => h("option", { value: s.id }, `${s.name} (${opened[s.id]})`)),
  );
  const render = () => {
    const picked = openedSets.filter((s) => !select.value || s.id === select.value);
    const rows = luckRows(getState(), sets, cards, select.value);
    const sum = luckSummary(
      rows,
      picked.reduce((n, s) => n + opened[s.id], 0),
    );
    const expected = Math.round(sum.expected);
    verdict.textContent =
      sum.mood === "none"
        ? t.stats.noneOpened
        : sum.mood === "early"
          ? t.stats.luck.early(sum.packsLeft > 10 ? Math.ceil(sum.packsLeft / 5) * 5 : sum.packsLeft)
          : t.stats.luck[sum.mood](sum.actual, expected);
    total.hidden = sum.mood === "none" || sum.mood === "early";
    if (!total.hidden)
      total.replaceChildren(
        gauge(sum.actual, sum.expected),
        h("p", { class: "luck__legend t-note", "aria-hidden": "true" }, h("span", null, t.stats.less), h("span", null, t.stats.usual), h("span", null, t.stats.more)),
      );
    detail.classList.toggle("luck__detail--bare", rows.length === 0);
    const [measured, unsure] = [false, true].map((e) => rows.filter((r) => tooEarly(r.actual, r.expected) === e));
    list.replaceChildren(...measured.map((r) => luckRow(r, true)));
    early.replaceChildren(...unsure.map((r) => luckRow(r, false)));
    earlyHead.hidden = unsure.length === 0;
    // sady, u kterých očekávaný počet nestojí na měření
    const estimated = picked.filter((s) => packProfile(s.id).basis).map((s) => s.name);
    note.textContent = [
      measured.length || !total.hidden ? t.stats.gaugeNote : "",
      unsure.length ? t.stats.earlyNote : "",
      t.stats.expectedNote,
      estimated.length ? t.stats.estimatedSets(estimated.join(", ")) : "",
    ]
      .filter(Boolean)
      .join(" ");
  };
  select.addEventListener("change", render);
  render();
  return h(
    "section",
    { class: "luck", "aria-label": t.stats.luckTitle },
    h("div", { class: "luck__lead" }, verdict, total, openedSets.length > 1 ? h("label", { class: "field luck__filter" }, select) : null),
    detail,
  );
}

// --- Síň slávy ------------------------------------------------------------------

/** Jeden god pack: obal a hodnota, všechny jeho karty a trhací pruh, kterým se otevře znovu. */
function hallPack(r: PullRecord, set: SetInfo | undefined, cards: Map<string, Card>): { el: HTMLElement; showValue: (total: PriceTotal) => void } {
  const value = pricePair();
  const pulled = r.cards
    .flatMap((ref) => {
      const card = cards.get(ref.id);
      return card ? [{ card, variant: ref.variant as Variant }] : [];
    })
    .sort((a, b) => rarityInfo(b.card.rarity).rank - rarityInfo(a.card.rarity).rank);
  const tear = tearStrip({ label: t.stats.replay, onopen: () => (location.hash = `#/replay/${r.at}`) });
  tear.el.classList.add("hall__replay");
  tear.el.setAttribute("aria-label", `${t.stats.replay}, ${set?.name ?? r.setId}`);
  const el = h(
    "article",
    { class: "hall__pack themed", style: setStyle(r.setId) },
    h("div", { class: "hall__wrap", "aria-hidden": "true" }, set ? packThumb(set) : null),
    h(
      "div",
      { class: "hall__about" },
      h("h3", { class: "t-hero" }, set?.name ?? r.setId),
      h("p", { class: "t-note" }, t.stats.pulledAt(dateFmt.format(r.at))),
      value.el,
    ),
    h(
      "div",
      { class: "hall__cards" },
      ...pulled.map(({ card, variant }) =>
        h(
          "button",
          {
            class: "hall__card",
            type: "button",
            onclick: () => set && openCardModal(card, set),
            "aria-label": `${cardNumber(card)}, ${card.name}, ${card.rarity}`,
          },
          cardEl(card, variant),
          h("span", { class: "hall__number" }, num(cardNumber(card)), rarityMark(card.rarity)),
        ),
      ),
    ),
    tear.el,
  );
  return { el, showValue: value.show };
}

function hallSection(sets: SetInfo[], cards: Map<string, Card>): HTMLElement {
  const hall = getState().hallOfFame;
  const list = h("div", { class: "hall" });
  let prices: Awaited<ReturnType<typeof loadSetPrices>> = {};
  const valueOf = (r: PullRecord) => {
    const total: PriceTotal = {};
    for (const ref of r.cards) addPrice(total, variantPrice(prices[ref.id], ref.variant));
    return total;
  };
  const amount = (total: PriceTotal) => total.eur ?? total.usd ?? 0;

  // Každý balíček se vytvoří jednou; řazení jen přeskládá hotové prvky a načtené ceny
  // doplní hodnotu. (Dřív se po načtení cen celý seznam vytvořil znovu: karty problikly
  // a klepnutí v tu chvíli mohlo trefit odkaz, který už na stránce nebyl.)
  const packs = hall.map((r) => ({ r, ...hallPack(r, sets.find((s) => s.id === r.setId), cards) }));
  let order: "new" | "value" = "new";
  const render = () => {
    const entries = [...packs];
    if (order === "value") entries.sort((a, b) => amount(valueOf(b.r)) - amount(valueOf(a.r)));
    list.replaceChildren(...entries.map((p) => p.el));
    if (entries.length === 0) list.append(emptyState("packs", t.stats.hallEmpty));
  };
  render();
  if (hall.length) {
    loadSetPrices([...new Set(hall.flatMap((r) => r.cards.map((c) => setIdOfCard(c.id))))]).then((p) => {
      prices = p;
      for (const { r, showValue } of packs) showValue(valueOf(r));
      if (order === "value") render();
    });
  }

  return h(
    "section",
    { class: "hall-section" },
    h(
      "div",
      { class: "hall__head" },
      h("h2", null, t.stats.hallTitle),
      hall.length ? h("p", { class: "t-note" }, t.stats.hallIntro) : null,
      hall.length > 1
        ? segment(
            t.stats.sort,
            [
              { value: "new", label: t.stats.newest },
              { value: "value", label: t.stats.mostValuable },
            ],
            order,
            (next) => {
              order = next;
              render();
            },
          )
        : null,
    ),
    list,
  );
}

export async function renderStats(root: HTMLElement) {
  const sets = await loadSets();
  const state = getState();
  // Karty jen ze sad, které hráč otevíral nebo jsou v Síni slávy / historii.
  const needed = new Set<string>(Object.keys(state.opened));
  for (const r of [...state.hallOfFame, ...state.history]) needed.add(r.setId);
  const setIds = sets.filter((s) => needed.has(s.id)).map((s) => s.id);
  const cards = await cardsById(setIds);

  // God packy z historie, otevřené dřív, než vznikla Síň slávy, se do ní doplní.
  addToHall(state.history.filter((r) => r.god));

  root.append(
    backLink("#/album", t.stats.back),
    h("h1", { class: "visually-hidden" }, t.stats.title),
    luckSection(sets, cards),
    hallSection(sets, cards),
  );
}
