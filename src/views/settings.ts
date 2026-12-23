import { lang, langPref, locale, setLangPref, t } from "../i18n";
import { isPersisted, lastBackup, markBackup } from "../storage";
import { accountSection, deleteAccountRow } from "./account";
import { exportState, importState, parseBackup, resetState, stateSummary } from "../store";
import { h, toast } from "../ui/dom";
import { icon } from "../ui/icons";
import { buttonGroup } from "../ui/kit";
import { listRow } from "../ui/parts";
import { CHARGE_MS, type Tier } from "../ui/reveal";
import { fxPrefs, setFxPrefs, sfxCharge, sfxFlip, sfxGodPack, sfxHit, sfxSwipe, sfxTear, unlockAudio } from "../ui/sfx";

const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

function fxToggle(key: "sound" | "vibrate", label: string, note?: string, onChange?: () => void) {
  const input = h("input", {
    type: "checkbox",
    checked: fxPrefs()[key],
    onchange: (e: Event) => {
      setFxPrefs({ [key]: (e.target as HTMLInputElement).checked });
      onChange?.();
      // Ukázka, jak to zní / jak to vibruje.
      if (fxPrefs()[key]) {
        unlockAudio();
        sfxHit(6);
      }
    },
  });
  return h("label", { class: "check" }, h("span", null, label, note ? h("small", { class: "t-note" }, note) : null), input);
}

function volumeSlider(): HTMLElement {
  const input = h("input", {
    type: "range",
    min: "0",
    max: "100",
    step: "5",
    value: String(Math.round(fxPrefs().volume * 100)),
    "aria-label": t.settings.volume,
  });
  // vyplněná část drážky
  const fill = () => input.style.setProperty("--value", `${input.value}%`);
  fill();
  input.addEventListener("input", () => {
    fill();
    setFxPrefs({ volume: Number(input.value) / 100 });
  });
  // po puštění posuvníku ukázka nové hlasitosti
  input.addEventListener("change", () => {
    unlockAudio();
    sfxHit(6);
  });
  return h("label", { class: "volume" }, h("span", null, t.settings.volume), input);
}

/** Ukázka odhalení vzácné karty: nabití, otočení a zvuk podle rarity (jako při otevírání). */
function previewRare(tier: Tier) {
  unlockAudio();
  const ms = CHARGE_MS[tier];
  sfxCharge(tier, ms);
  setTimeout(sfxFlip, ms);
  setTimeout(() => sfxHit(({ 0: 4, 1: 4, 2: 6, 3: 8, 4: 9 } as const)[tier]), ms + 300);
}

/** Ukázky zvuků: výběr a jedno tlačítko, které vybraný zvuk přehraje. */
function soundSample(): HTMLElement {
  const samples: [label: string, play: () => void][] = [
    [t.settings.sampleTear, sfxTear],
    [t.settings.sampleSwipe, () => sfxSwipe(Math.random() < 0.5 ? -1 : 1)],
    ["Double Rare", () => previewRare(1)],
    ["Illustration Rare, Ultra Rare", () => previewRare(2)],
    ["Special Illustration Rare", () => previewRare(3)],
    [t.settings.sampleGold, () => previewRare(4)],
    ["God pack", sfxGodPack],
  ];
  const select = h("select", null, ...samples.map(([label], i) => h("option", { value: String(i) }, label)));
  const play = () => {
    unlockAudio();
    samples[Number(select.value)][1]();
  };
  return h(
    "div",
    { class: "sample" },
    h("label", { class: "field" }, h("span", null, t.settings.samples), select),
    h("button", { class: "btn", type: "button", onclick: play }, icon("play"), t.settings.play),
  );
}

/** Hlasitost a ukázky mají smysl jen se zapnutým zvukem, jinak nejsou vidět. */
function soundControls(): { el: HTMLElement; sync: () => void } {
  const el = h("div", null, volumeSlider(), soundSample());
  const sync = () => {
    el.hidden = !fxPrefs().sound;
  };
  sync();
  return { el, sync };
}

/** Volba jazyka: podle zařízení, nebo natvrdo čeština / angličtina (změna obnoví stránku). */
function languageSelect(): HTMLElement {
  const select = h(
    "select",
    { "aria-label": t.settings.languageTitle },
    h("option", { value: "auto", selected: langPref === "auto" }, `${t.settings.languageAuto} (${lang === "cs" ? "Čeština" : "English"})`),
    h("option", { value: "cs", selected: langPref === "cs" }, "Čeština"),
    h("option", { value: "en", selected: langPref === "en" }, "English"),
  );
  select.addEventListener("change", () => setLangPref(select.value as "auto" | "cs" | "en"));
  return h("label", { class: "field" }, select);
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function renderSettings(root: HTMLElement) {
  const sound = soundControls();
  const fileInput = h("input", {
    type: "file",
    accept: "application/json,.json",
    class: "hidden",
    onchange: async (e: Event) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      // Stejný soubor půjde vybrat znovu.
      input.value = "";
      if (!file) return;
      try {
        const backup = parseBackup(await file.text());
        const next = stateSummary(backup);
        const now = stateSummary();
        const question = t.settings.restoreConfirm(next.cards, next.packs, now.cards, now.packs);
        if (now.cards + now.packs > 0 && !confirm(question)) return;
        importState(backup);
        toast(t.settings.restored);
        refreshStatus();
      } catch (err) {
        toast(err instanceof Error ? err.message : t.settings.restoreFailed);
      }
    },
  });

  const status = h("p", { class: "t-note" });
  const refreshStatus = async () => {
    const at = lastBackup();
    const persisted = await isPersisted();
    status.textContent =
      t.settings.lastBackup(at ? dateFmt.format(at) : null) + (persisted ? t.settings.persisted : t.settings.notPersisted);
  };
  refreshStatus();

  const link = (href: string, label: string) => h("a", { href, target: "_blank", rel: "noopener" }, label);
  root.append(
    h("h1", null, t.settings.title),
    h(
      "div",
      { class: "settings" },
      h(
        "div",
        { class: "settings__group" },
        accountSection(),
        h(
          "section",
          null,
          h("h2", null, t.settings.backupTitle),
          h("p", null, t.settings.backupIntro),
          buttonGroup(
            t.settings.backupTitle,
            h(
              "button",
              {
                class: "btn",
                type: "button",
                onclick: () => {
                  download(`booster-lab-${new Date().toISOString().slice(0, 10)}.json`, exportState());
                  markBackup();
                  refreshStatus();
                },
              },
              t.settings.download,
            ),
            h("button", { class: "btn", type: "button", onclick: () => fileInput.click() }, t.settings.upload),
          ),
          fileInput,
          status,
        ),
      ),
      h(
        "div",
        { class: "settings__group" },
        h(
          "section",
          null,
          h("h2", null, t.settings.soundTitle),
          fxToggle("sound", t.settings.sound, undefined, sound.sync),
          sound.el,
          fxToggle("vibrate", t.settings.vibrate, "vibrate" in navigator ? undefined : t.settings.noVibrate),
        ),
        h("section", null, h("h2", null, t.settings.languageTitle), languageSelect()),
      ),
      // mazání stranou od běžných voleb, na telefonu až pod nimi
      h(
        "section",
        { class: "settings__danger" },
        h("h2", null, t.settings.dangerTitle),
        h("p", { class: "t-note" }, t.settings.dangerNote),
        listRow(
          "trash",
          t.settings.reset,
          () => {
            if (confirm(t.settings.resetConfirm)) {
              resetState();
              toast(t.settings.resetDone);
            }
          },
          true,
        ),
        ...deleteAccountRow(),
      ),
      h(
        "section",
        { class: "settings__about" },
        h("h2", null, t.settings.dataTitle),
        h("p", null, t.settings.dataCards, link("https://github.com/PokemonTCG/pokemon-tcg-data", "PokemonTCG/pokemon-tcg-data"), t.settings.dataCardsNote),
        h("p", null, t.settings.dataPrices, link("https://tcgdex.dev", "TCGdex"), t.settings.dataPricesNote),
        h("p", null, t.settings.dataOdds),
        h("h2", null, t.settings.disclaimerTitle),
        h("p", null, t.settings.disclaimer),
      ),
    ),
  );
}
