// Účet v nastavení: stav synchronizace, změna hesla, odhlášení a smazání účtu. Přihlášení a nový účet jsou na přihlašovací obrazovce (login.ts).
import { changePassword, CloudError, cloudEnabled, currentSession, deleteAccount, signOut } from "../cloud";
import { locale, t } from "../i18n";
import { flushSync, onSyncChange, syncNow, syncStatus } from "../sync";
import { h, toast } from "../ui/dom";
import { listRow } from "../ui/parts";

const timeFmt = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });

/** Chyba ze Supabase srozumitelně. */
export function accountError(err: unknown): string {
  if (!(err instanceof CloudError)) return t.account.errOther(String(err));
  switch (err.code) {
    case "user_already_exists":
    case "email_exists":
      return t.account.errTaken;
    case "invalid_credentials":
    case "invalid_grant":
      return t.account.errWrong;
    case "weak_password":
      return t.account.errWeak;
    case "invalid_username":
      return t.account.errName;
    case "offline":
      return t.account.errOffline;
    case "confirm_email_enabled":
    case "email_address_invalid":
    case "email_not_confirmed":
      return t.account.errConfig;
    default:
      return t.account.errOther(err.message);
  }
}

export const field = (label: string, input: HTMLInputElement) => h("label", { class: "field" }, h("span", null, label), input);

/** Stav synchronizace slovy; sám se mění, dokud je na stránce. */
function syncLine(): HTMLElement {
  const status = h("p", { class: "t-note", role: "status" });
  const render = () => {
    const { status: s, lastSync } = syncStatus();
    status.textContent =
      s === "syncing"
        ? t.account.syncing
        : s === "offline"
          ? t.account.offline
          : s === "error"
            ? t.account.syncError
            : lastSync
              ? t.account.synced(timeFmt.format(lastSync))
              : "";
  };
  render();
  const off = onSyncChange(() => (status.isConnected ? render() : off()));
  return status;
}

/** Změna hesla: formulář se rozbalí pod řádkem, kterým se otevírá. */
function passwordForm(username: string) {
  const error = h("p", { class: "account__error", role: "alert" });
  const current = h("input", { type: "password", autocomplete: "current-password", required: "" });
  const next = h("input", { type: "password", autocomplete: "new-password", required: "" });
  const next2 = h("input", { type: "password", autocomplete: "new-password", required: "" });
  const save = h("button", { class: "btn btn--primary", type: "submit" }, t.account.save);
  const form = h(
    "form",
    { class: "account__fields", hidden: "", novalidate: "" },
    // správce hesel podle něj pozná, ke kterému účtu nové heslo patří
    h("input", { type: "text", autocomplete: "username", value: username, readonly: "", class: "visually-hidden", tabindex: "-1", "aria-hidden": "true" }),
    field(t.account.currentPassword, current),
    field(t.account.newPassword, next),
    field(t.account.newPassword2, next2),
    error,
    save,
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.textContent = "";
    if (next.value !== next2.value) {
      error.textContent = t.account.mismatch;
      next2.focus();
      return;
    }
    save.disabled = true;
    try {
      await changePassword(current.value, next.value);
      form.reset();
      toggle(false);
      toast(t.account.passwordChanged);
    } catch (err) {
      error.textContent = accountError(err);
    } finally {
      save.disabled = false;
    }
  });
  const row = listRow("key", t.account.changePassword, () => toggle(form.hidden));
  row.setAttribute("aria-expanded", "false");
  const toggle = (open: boolean) => {
    form.hidden = !open;
    row.setAttribute("aria-expanded", String(open));
    if (open) current.focus();
  };
  return { row, form };
}

/** Sekce Účet; bez nastaveného Supabase nebo přihlášení se neukazuje (null). */
export function accountSection(): HTMLElement | null {
  const session = currentSession();
  if (!cloudEnabled() || !session) return null;
  const password = passwordForm(session.username);
  return h(
    "section",
    { "aria-label": t.account.title },
    h("h2", null, t.account.signedInAs(session.username)),
    syncLine(),
    listRow("sync", t.account.syncNow, () => syncNow()),
    password.row,
    password.form,
    listRow("logout", t.account.signOut, async (e) => {
      const button = e.currentTarget as HTMLButtonElement;
      button.disabled = true;
      // neodeslané změny nejdřív do cloudu; bez připojení zůstanou jen tady
      if (!(await flushSync()) && !confirm(t.account.unsyncedSignOut)) {
        button.disabled = false;
        return;
      }
      await signOut();
      toast(t.account.signedOut);
    }),
  );
}

/** Smazání účtu (patří k ostatnímu mazání na konci nastavení); bez přihlášení null. */
export function deleteAccountRow(): (HTMLElement | null)[] {
  if (!cloudEnabled() || !currentSession()) return [];
  const error = h("p", { class: "account__error", role: "alert" });
  const row = listRow(
    "trash",
    t.account.deleteAccount,
    async () => {
      if (!confirm(t.account.deleteConfirm)) return;
      error.textContent = "";
      try {
        await deleteAccount();
        toast(t.account.deleted);
      } catch (err) {
        error.textContent = accountError(err);
      }
    },
    true,
  );
  return [row, error];
}
