// Sekce Účet v nastavení: změna hesla, odhlášení a smazání účtu; stav synchronizace
// sbírky. Přihlášení a nový účet jsou na přihlašovací obrazovce (login.ts).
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

function signedInView(error: HTMLElement): HTMLElement {
  const session = currentSession()!;
  const status = h("span", { class: "muted small" });
  const renderStatus = () => {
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
  renderStatus();
  const off = onSyncChange(() => (status.isConnected ? renderStatus() : off()));

  // změna hesla (rozbalovací formulář)
  const current = h("input", { type: "password", autocomplete: "current-password" });
  const next = h("input", { type: "password", autocomplete: "new-password" });
  const next2 = h("input", { type: "password", autocomplete: "new-password" });
  const save = h("button", { class: "btn btn--primary" }, t.account.save);
  const form = h(
    "div",
    { class: "account__fields hidden" },
    field(t.account.currentPassword, current),
    field(t.account.newPassword, next),
    field(t.account.newPassword2, next2),
    h("div", { class: "row" }, save),
  );
  save.addEventListener("click", async () => {
    error.textContent = "";
    if (next.value !== next2.value) {
      error.textContent = t.account.mismatch;
      return;
    }
    save.disabled = true;
    try {
      await changePassword(current.value, next.value);
      current.value = next.value = next2.value = "";
      form.classList.add("hidden");
      toast(t.account.passwordChanged);
    } catch (err) {
      error.textContent = accountError(err);
    } finally {
      save.disabled = false;
    }
  });

  return h(
    "div",
    { class: "account" },
    h(
      "div",
      { class: "account__who" },
      h("span", { class: "account__avatar", "aria-hidden": "true" }, session.username.slice(0, 1).toUpperCase()),
      h("div", null, h("strong", null, t.account.signedInAs(session.username)), status),
    ),
    listRow("sync", t.account.syncNow, () => syncNow()),
    listRow("key", t.account.changePassword, () => form.classList.toggle("hidden")),
    form,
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
    listRow(
      "trash",
      t.account.deleteAccount,
      async () => {
        if (!confirm(t.account.deleteConfirm)) return;
        try {
          await deleteAccount();
          toast(t.account.deleted);
        } catch (err) {
          error.textContent = accountError(err);
        }
      },
      true,
    ),
    error,
  );
}

/** Sekce Účet; bez nastaveného Supabase nebo přihlášení se neukazuje (null). */
export function accountSection(): HTMLElement | null {
  if (!cloudEnabled() || !currentSession()) return null;
  const error = h("p", { class: "account__error", role: "alert" });
  return h("section", { class: "panel", "aria-label": t.account.title }, signedInView(error));
}
