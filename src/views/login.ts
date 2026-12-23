// Přihlašovací obrazovka: když je nastavený Supabase, bez účtu se do aplikace nejde.
// Po přihlášení main.ts sám vykreslí obrazovku podle adresy (reaguje na změnu účtu).
import { currentSession, signIn, signUp } from "../cloud";
import { cardNumber, loadCards, loadSets } from "../data";
import { t } from "../i18n";
import { h, toast } from "../ui/dom";
import { numberSlot } from "../ui/kit";
import { setTheme } from "../ui/theme";
import { accountError, field } from "./account";

/** Poslední karty sady bývají nejvzácnější; telefon ukáže jen druhou polovinu stěny (login.css). */
const WALL = 16;
/** Které karty ze stěny už „jsou nalezené“; zbytek zůstane jako díry s číslem. */
const FOUND = new Set([0, 2, 3, 5, 8, 9, 10, 12, 14, 15]);

/**
 * Konec seznamu nejnovější sady: díry s čísly, do kterých zapadnou karty, jak se stahují.
 * Bez sítě zůstanou díry, takže obrazovka nikdy není prázdná.
 */
function cardWall(): HTMLElement {
  const wall = h("div", { class: "login__wall", "aria-hidden": "true" }, ...Array.from({ length: WALL }, (_, i) => numberSlot(i + 1)));
  loadSets()
    .then(async ([newest]) => {
      const cards = (await loadCards(newest.id)).slice(-WALL);
      // mezitím se hráč mohl přihlásit a barvy si už určuje jiná obrazovka
      if (!wall.isConnected) return;
      setTheme(newest.id);
      wall.replaceChildren(
        ...cards.map((card, i) => {
          const slot = numberSlot(cardNumber(card));
          if (!FOUND.has(i)) return slot;
          const img = h("img", { loading: "lazy", src: card.img, alt: "" });
          img.addEventListener("load", () => img.classList.add("is-here"));
          return h("div", { class: "login__found" }, slot, img);
        }),
      );
    })
    .catch(() => undefined);
  return wall;
}

/**
 * Klávesnice telefonu zakryje spodek stránky, aniž by se stránka zmenšila. Po dobu psaní se proto
 * stěna karet schová, pod formulářem přibude místo a tlačítko se posune nad klávesnici.
 */
function keepAboveKeyboard(root: HTMLElement, submit: HTMLElement) {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const update = () => {
    if (!root.isConnected) return viewport.removeEventListener("resize", update);
    const keyboard = Math.max(0, innerHeight - viewport.height);
    const typing = keyboard > 120;
    root.classList.toggle("login--typing", typing);
    root.style.setProperty("--keyboard", typing ? `${keyboard}px` : "0px");
    if (!typing) return;
    const below = submit.getBoundingClientRect().bottom + 12 - (viewport.offsetTop + viewport.height);
    if (below > 0) window.scrollBy(0, below);
  };
  viewport.addEventListener("resize", update);
}

export function renderLogin(root: HTMLElement) {
  let mode: "in" | "up" = "in";
  const name = h("input", { type: "text", name: "username", autocomplete: "username", autocapitalize: "none", spellcheck: "false", maxlength: "20", required: "" });
  const password = h("input", { type: "password", name: "password", required: "" });
  const password2 = h("input", { type: "password", name: "password2", autocomplete: "new-password" });
  const again = field(t.login.password2, password2);
  const rules = h("span", { class: "t-note", id: "login-rules" }, t.login.nameRules);
  const nameField = field(t.account.username, name);
  nameField.append(rules);
  const error = h("p", { class: "account__error", role: "alert" });
  const offline = h("p", { class: "login__offline", role: "status" });
  const submit = h("button", { class: "btn btn--primary login__submit", type: "submit" });
  const tabIn = h("button", { type: "button", role: "tab" }, t.login.tabSignIn);
  const tabUp = h("button", { type: "button", role: "tab" }, t.login.tabSignUp);

  const setMode = (next: "in" | "up") => {
    mode = next;
    tabIn.setAttribute("aria-selected", String(mode === "in"));
    tabUp.setAttribute("aria-selected", String(mode === "up"));
    again.classList.toggle("hidden", mode === "in");
    rules.classList.toggle("hidden", mode === "in");
    if (mode === "up") name.setAttribute("aria-describedby", "login-rules");
    else name.removeAttribute("aria-describedby");
    password.autocomplete = mode === "in" ? "current-password" : "new-password";
    submit.textContent = mode === "in" ? t.account.signIn : t.account.signUp;
    error.textContent = "";
  };
  tabIn.addEventListener("click", () => setMode("in"));
  tabUp.addEventListener("click", () => setMode("up"));
  setMode("in");
  const showOffline = () => {
    if (!root.isConnected) return ["online", "offline"].forEach((type) => window.removeEventListener(type, showOffline));
    offline.textContent = navigator.onLine ? "" : t.login.offline;
  };
  ["online", "offline"].forEach((type) => window.addEventListener(type, showOffline));
  showOffline();

  const form = h(
    "form",
    { class: "login__form", novalidate: "" },
    h("div", { class: "segment", role: "tablist" }, tabIn, tabUp),
    h("div", { class: "account__fields" }, nameField, field(t.account.password, password), again),
    error,
    offline,
    submit,
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.textContent = "";
    if (mode === "up" && password.value !== password2.value) {
      error.textContent = t.account.mismatch;
      password2.focus();
      return;
    }
    submit.disabled = true;
    submit.textContent = t.account.working;
    try {
      await (mode === "in" ? signIn : signUp)(name.value, password.value);
      toast(t.account.welcome(currentSession()?.username ?? ""));
    } catch (err) {
      error.textContent = accountError(err);
      submit.disabled = false;
      submit.textContent = mode === "in" ? t.account.signIn : t.account.signUp;
    }
  });

  root.append(
    h(
      "section",
      { class: "login" },
      cardWall(),
      h(
        "div",
        { class: "login__side" },
        h("h1", null, "Booster Lab"),
        h("p", { class: "login__intro" }, t.login.intro),
        form,
        h("p", { class: "t-note" }, t.login.forgotNote),
      ),
    ),
  );
  keepAboveKeyboard(root, submit);
  // na telefonu by klávesnice hned zakryla půl obrazovky
  if (matchMedia("(pointer: fine)").matches) name.focus();
}
