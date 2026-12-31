// Směna duplikátů (#/trade/:cardId): vlevo nahoře místo po kartě, která se plní podle toho,
// kolik nabídka pokryje; pod ním kusy navíc po raritách. Pravidla a ceny jsou v src/trade.ts.
import { cardNumber, loadCards, loadSets, setOfCard } from "../data";
import { locale, t } from "../i18n";
import { rarityInfo, VARIANT_LABEL } from "../odds";
import { formatEur } from "../prices";
import { subscribe, type TradeErrorCode } from "../store";
import { listSpares, loadMarket, makeTrade, type Market, type Offer, pickOffer, quoteTrade, type Spare, SPARE_RATE } from "../trade";
import type { Card, SetInfo } from "../types";
import { h, prefersReducedMotion, sleep } from "../ui/dom";
import { cardEl, enableFoil, enableTilt, preload } from "../ui/holo";
import { icon } from "../ui/icons";
import { actionBar, numberSlot, ownedPositions, rarityMark, score, setMap } from "../ui/kit";
import { openModal } from "../ui/modal";
import { emptyState, titleRow } from "../ui/parts";
import { burst, calmReveal, charge, CHARGE_MS, glint, tierOf, veil } from "../ui/reveal";
import { sfxCharge, sfxFlip, sfxHit } from "../ui/sfx";
import { setTheme } from "../ui/theme";

/** Hodnota kusu po započtení poloviny; u nejlevnějších karet vyjde i půl centu. */
const eachFmt = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 3 });
const counted = (cents: number) => (cents * SPARE_RATE) / 100;

const total = (offer: Offer) => Object.values(offer).reduce((a, b) => a + b, 0);

export async function renderTrade(root: HTMLElement, id = "") {
  const sets = await loadSets();
  const set = setOfCard(id, sets);
  const card = set && (await loadCards(set.id)).find((c) => c.id === id);
  root.classList.add("trade");
  if (!set || !card) {
    root.append(
      titleRow("#/album", t.album.allSets, t.trade.title),
      emptyState("album", t.trade.errors.unknown_card, h("a", { class: "btn", href: "#/album" }, t.common.toAlbum)),
    );
    return;
  }
  setTheme(set.id);

  // --- Chtěná karta: díra s číslem, kterou karta zespodu zaplňuje ---
  const fill = h("div", { class: "trade__fill" }, cardEl(card, "normal"));
  const price = h("p", { class: "t-fig" }, "…");
  const place = h("div", { class: "trade__place", role: "progressbar", "aria-label": t.trade.offer, "aria-valuemin": "0", "aria-valuemax": "100" }, numberSlot(cardNumber(card)), fill);
  const body = h("div", { class: "trade__offer" });
  const note = h("p", { class: "t-note trade__note" }, t.trade.intro);
  root.append(
    h(
      "div",
      { class: "trade__side" },
      titleRow(`#/album/${set.id}`, set.name, t.trade.title),
      h(
        "section",
        { class: "trade__wanted", "aria-label": t.trade.wanted },
        place,
        h("div", null, h("h2", { class: "t-hero" }, card.name), h("p", { class: "trade__rarity" }, rarityMark(card.rarity, false), card.rarity), price),
      ),
      note,
    ),
    body,
  );

  const market = await loadMarket(id);
  if (!root.isConnected) return;
  runOffer({ root, body, place, price, note, market, card, set, sets });
}

interface Screen {
  root: HTMLElement;
  body: HTMLElement;
  place: HTMLElement;
  price: HTMLElement;
  note: HTMLElement;
  market: Market;
  card: Card;
  set: SetInfo;
  sets: SetInfo[];
}

function runOffer(screen: Screen) {
  const { root, body, place, price, note, market, card, set, sets } = screen;
  let offer: Offer = {};
  let spares: Spare[] = [];
  /** Chyba posledního pokusu o směnu (stav se mezitím změnil v jiném okně). */
  let failed: TradeErrorCode | null = null;
  let done = false;
  let updates: (() => void)[] = [];

  // --- Lišta: kolik nabídka pokryje a co s ní ---
  const amount = h("b", null);
  const status = h("span", { role: "status" });
  const meter = h("span");
  const pick = h("button", { class: "btn", type: "button" }, t.trade.pickForMe);
  const confirm = h("button", { class: "btn", type: "button" });
  const bar = actionBar(
    h("div", { class: "trade__meter", "aria-hidden": "true" }, meter),
    h("p", { class: "trade__sum" }, amount, status),
    h("div", { class: "trade__actions" }, pick, confirm),
  );
  bar.classList.add("trade__bar");
  const clear = h("button", { class: "link", type: "button", onclick: () => ((offer = {}), update()) }, t.trade.clear);

  const spareKeys = () => spares.map((s) => `${s.key}:${s.count}`).join();
  /** Všechny kusy navíc ještě na kartu nestačí. */
  const all = () => quoteTrade(card.id, Object.fromEntries(spares.map((s) => [s.key, s.count])), market);

  const update = (keepError = false) => {
    if (!keepError) failed = null;
    for (const key of Object.keys(offer)) if (!offer[key]) delete offer[key];
    const quote = quoteTrade(card.id, offer, market);
    const pieces = total(offer);
    const ready = quote.error === null;
    const need = quote.price ?? 0;
    place.style.setProperty("--fill", quote.progress.toFixed(4));
    place.setAttribute("aria-valuenow", String(Math.floor(quote.progress * 100)));
    place.setAttribute("aria-valuetext", t.trade.value(formatEur(quote.value), formatEur(need)));
    meter.style.transform = `scaleX(${quote.progress})`;
    amount.textContent = t.trade.value(formatEur(quote.value), formatEur(need));
    const over = quote.value - need;
    status.textContent = failed
      ? t.trade.errors[failed]
      : quote.error === "empty_offer"
        ? t.trade.errors.empty_offer
        : quote.error === "too_little"
          ? t.trade.missing(formatEur(quote.missing))
          : quote.error
            ? t.trade.errors[quote.error]
            : over >= 0.1
              ? t.trade.over(formatEur(over))
              : t.trade.enough;
    status.classList.toggle("is-error", Boolean(failed));
    confirm.textContent = t.trade.trade(pieces);
    confirm.disabled = !ready;
    // žlutá je vždy jen jedna: nejdřív výběr, pak směna
    confirm.classList.toggle("btn--primary", ready);
    pick.classList.toggle("btn--primary", !ready && !pick.disabled);
    clear.hidden = pieces === 0;
    updates.forEach((fn) => fn());
  };

  pick.addEventListener("click", () => {
    const best = pickOffer(card.id, market);
    if (!best) return;
    offer = best;
    update();
  });
  confirm.addEventListener("click", () => {
    const pieces = Object.entries(offer);
    const leaving = spares.filter((s) => offer[s.key]);
    askTrade(card, sets, leaving, offer, total(offer), () => {
      done = true;
      const error = makeTrade(card.id, Object.fromEntries(pieces), market);
      if (error === null) return void arrive(root, card, set);
      done = false;
      failed = error;
      sync(true);
    });
  });

  /** Srovná obrazovku se stavem sbírky (po načtení a po změně v jiném okně). */
  const sync = (force = false) => {
    if (done) return;
    const before = spareKeys();
    spares = listSpares(market).filter((s) => s.card.id !== card.id);
    if (!force && before === spareKeys() && body.childElementCount) return;
    const free = new Map(spares.map((s) => [s.key, s.count]));
    for (const key of Object.keys(offer)) offer[key] = Math.min(offer[key], free.get(key) ?? 0);
    draw();
  };

  /** Konec bez nabídky: kartu už hráč má, nemá cenu, nebo není co dát. */
  const stop = (text: string, href: string, label: string) => {
    updates = [];
    bar.remove();
    body.replaceChildren(h("div", { class: "trade__stop" }, h("p", null, text), h("a", { class: "btn btn--primary", href }, label)));
  };

  const draw = () => {
    const quote = quoteTrade(card.id, offer, market);
    price.textContent = quote.price === null ? t.trade.errors.no_price : t.trade.price(formatEur(quote.price));
    price.classList.toggle("t-fig", quote.price !== null);
    if (quote.error === "already_owned") {
      place.style.setProperty("--fill", "1");
      return stop(t.trade.errors.already_owned, `#/album/${set.id}`, t.common.toAlbum);
    }
    if (quote.error === "no_price") return stop(t.trade.errors.no_price, `#/album/${set.id}`, t.common.toAlbum);
    if (spares.length === 0) return stop(t.trade.noSpares, "#/shop", t.common.toShop);

    const most = all();
    const enough = most.error === null;
    pick.disabled = !enough;
    const capped = spares.some((s) => {
      const p = market.prices[s.card.id];
      return Math.round(((s.variant === "normal" ? p?.eur : (p?.eurReverse ?? p?.eur)) ?? 0) * 100) > s.cents;
    });
    const marketPrice = market.prices[card.id]?.eur ?? 0;
    const full = quote.price !== null && marketPrice - quote.price >= 0.01;
    note.textContent = [full && t.trade.priceCapped(formatEur(marketPrice)), t.trade.intro, capped && t.trade.capped].filter(Boolean).join(" ");

    updates = [];
    const groups = new Map<string, Spare[]>();
    const rank = (s: Spare) => rarityInfo(s.card.rarity).rank;
    for (const s of [...spares].sort((a, b) => rank(a) - rank(b))) groups.set(s.card.rarity, [...(groups.get(s.card.rarity) ?? []), s]);
    body.replaceChildren(
      enough ? "" : h("p", { class: "trade__short" }, t.trade.allWorth(formatEur(most.value), formatEur(most.missing))),
      h("div", { class: "trade__head" }, h("h2", null, t.trade.offer), clear),
      ...[...groups].map(([rarity, items], i) => group(rarity, items, i === 0 && spares.length <= 40)),
    );
    if (!bar.isConnected) root.append(bar);
    update(true);
  };

  /** Skupina jedné rarity: kolik kusů z kolika dávám a za kolik; jednotlivé karty po rozbalení. */
  const group = (rarity: string, items: Spare[], open: boolean) => {
    const free = items.reduce((n, s) => n + s.count, 0);
    const given = h("span");
    const worth = h("b");
    const toggle = h("button", { class: "btn", type: "button" });
    const list = h("ul", { class: "trade__cards" });
    const more = h(
      "button",
      { class: "trade__open", type: "button", "aria-expanded": "false" },
      rarityMark(rarity),
      h("span", null, h("span", { class: "t-name" }, rarity), h("span", { class: "t-note" }, given, " ", worth)),
      icon("down"),
    );
    list.hidden = true;
    const expand = (to: boolean) => {
      if (to && !list.childElementCount) list.append(...items.map(row));
      list.hidden = !to;
      more.setAttribute("aria-expanded", String(to));
    };
    more.addEventListener("click", () => expand(list.hidden));
    toggle.addEventListener("click", () => {
      const full = items.every((s) => offer[s.key] === s.count);
      for (const s of items) offer[s.key] = full ? 0 : s.count;
      update();
    });
    const refresh = () => {
      const n = items.reduce((sum, s) => sum + (offer[s.key] ?? 0), 0);
      const cents = items.reduce((sum, s) => sum + s.cents * (n ? (offer[s.key] ?? 0) : s.count), 0);
      given.textContent = n ? t.trade.given(n, free) : t.trade.spare(free);
      worth.textContent = formatEur(counted(cents));
      toggle.textContent = n === free ? t.trade.giveNone : t.trade.giveAll;
      toggle.setAttribute("aria-label", `${toggle.textContent}, ${rarity}`);
      el.classList.toggle("is-given", n > 0);
    };
    const el = h("section", { class: "trade__group" }, h("div", { class: "trade__row" }, more, toggle), list);
    updates.push(refresh);
    expand(open);
    return el;
  };

  /** Karta navíc s počtem, který dávám. */
  const row = (spare: Spare) => {
    const { key, card: own, variant, count, cents } = spare;
    const n = h("b", { class: "num" });
    const step = (by: number) => {
      offer[key] = Math.min(count, Math.max(0, (offer[key] ?? 0) + by));
      update();
    };
    const less = h("button", { class: "btn btn--icon", type: "button", "aria-label": `${t.trade.less}, ${own.name}`, onclick: () => step(-1) }, icon("minus"));
    const more = h("button", { class: "btn btn--icon", type: "button", "aria-label": `${t.trade.more}, ${own.name}`, onclick: () => step(1) }, icon("plus"));
    const refresh = () => {
      const given = offer[key] ?? 0;
      n.textContent = String(given);
      less.disabled = given === 0;
      more.disabled = given === count;
      el.classList.toggle("is-given", given > 0);
    };
    const el = h(
      "li",
      { class: "trade__card" },
      cardEl(own, variant),
      h(
        "div",
        null,
        h("span", { class: "t-name" }, `${cardNumber(own)} ${own.name}`),
        h("span", { class: "t-note" }, [variant !== "normal" && VARIANT_LABEL[variant], t.trade.spare(count), t.trade.each(eachFmt.format(counted(cents)))].filter(Boolean).join(", ")),
      ),
      less,
      n,
      more,
    );
    updates.push(refresh);
    refresh();
    return el;
  };

  const off = subscribe(() => (root.isConnected && !done ? sync() : off()));
  sync(true);
}

/** Potvrzení: přesný seznam kusů, které ze sbírky odejdou. */
function askTrade(card: Card, sets: SetInfo[], leaving: Spare[], offer: Offer, pieces: number, onconfirm: () => void) {
  const close = openModal(
    h(
      "div",
      { class: "trade-ask" },
      h("h2", null, t.trade.confirmText(pieces, card.name)),
      h("p", { class: "t-note" }, t.trade.leaves),
      h(
        "ul",
        null,
        ...leaving.map((s) =>
          h(
            "li",
            null,
            h("b", null, `${offer[s.key]}×`),
            h("span", null, `${cardNumber(s.card)} ${s.card.name}`),
            rarityMark(s.card.rarity),
            h("span", { class: "t-note" }, [setOfCard(s.card.id, sets)?.name, s.variant !== "normal" && VARIANT_LABEL[s.variant]].filter(Boolean).join(", ")),
          ),
        ),
      ),
      h(
        "div",
        { class: "filters__actions" },
        h("button", { class: "btn", type: "button", onclick: () => close() }, t.trade.back),
        h("button", { class: "btn btn--primary", type: "button", onclick: () => (close(), onconfirm()) }, t.trade.confirm),
      ),
    ),
    "themed",
  );
}

/** Příchod karty: dopadne do svého místa a odhalí se stejně jako z balíčku. */
async function arrive(root: HTMLElement, card: Card, set: SetInfo) {
  const info = rarityInfo(card.rarity);
  const tier = tierOf(info.rank);
  const reduced = prefersReducedMotion();
  const owned = await ownedPositions(set.id);
  const at = (await loadCards(set.id)).findIndex((c) => c.id === card.id) + 1;
  await Promise.race([preload([card.imgLarge]), sleep(1500)]);
  if (!root.isConnected) return;

  const face = cardEl(card, "normal", { large: true });
  const tilt = enableTilt(face);
  const item = h("div", { class: "pile__item is-current is-hit" }, h("div", { class: "flip" }, h("div", { class: "flip__front" }, face, tier >= 2 ? veil(info.color, tier) : null)));
  const slot = numberSlot(cardNumber(card));
  const pile = h("div", { class: "pile" }, slot, item);
  const stage = h("div", { class: "stage arrival__stage" }, pile);
  const title = h("h1", { class: "t-hero", tabindex: "-1" }, t.trade.done(card.name));
  const map = setMap(set, { owned, fresh: new Set([at]) });
  root.className = "view-root arrival";
  root.replaceChildren(
    stage,
    h(
      "section",
      { class: "arrival__text" },
      title,
      h("div", { class: "arrival__score" }, score(owned.size, set.total), map.el),
      h("div", { class: "row" }, h("a", { class: "btn btn--primary", href: `#/album/${set.id}`, "data-back": "" }, t.common.toAlbum), h("a", { class: "btn", href: "#/showcase" }, t.showcase.title)),
    ),
  );
  enableFoil(face, card, "normal");
  window.scrollTo({ top: 0 });
  title.focus({ preventScroll: true });

  const target = { stage, pile, item, tier, color: info.color, name: card.rarity };
  if (reduced) {
    sfxHit(info.rank);
    if (tier) calmReveal(target);
    return;
  }
  sfxFlip();
  await item.animate(
    [
      { transform: "translateY(-46px) scale(1.14) rotate(3deg)", opacity: 0 },
      { opacity: 1, offset: 0.35 },
      { transform: "none", opacity: 1 },
    ],
    { duration: 420, delay: 260, easing: "cubic-bezier(0.3, 0.9, 0.3, 1)", fill: "backwards" },
  ).finished;
  slot.remove();
  if (tier === 0) return glint(item);
  if (tier >= 2) {
    sfxCharge(tier, CHARGE_MS[tier]);
    const discharge = charge(target);
    await sleep(CHARGE_MS[tier]);
    discharge();
  }
  if (!root.isConnected) return;
  sfxHit(info.rank);
  burst(target);
  if (tier >= 2) tilt.show([0, 0, 1500, 2400, 3200][tier], [0, 0, 0.42, 0.62, 0.78][tier]);
}
