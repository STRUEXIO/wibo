import { uiText, uiLocale } from "../shared/i18n.mjs";
export type Account = {
  id: string;
  name: string;
  email: string;
  admin: boolean;
  disabled: boolean;
  revision: number;
};
export type AccountInput = Pick<
  Account,
  "name" | "email" | "admin" | "disabled" | "revision"
>;
export type AccountDraftGuard = { dirty: boolean; busy: boolean };
export const cleanAccountGuard: AccountDraftGuard = {
  dirty: false,
  busy: false,
};
const collator = new Intl.Collator(uiLocale(), {
  numeric: true,
  sensitivity: "base",
});
const searchable = (text: string) =>
  text.normalize("NFC").toLocaleLowerCase(uiLocale());

export function accountResults(
  accounts: Account[],
  query: string,
  status: string,
  role: string,
  sort: string,
) {
  const words = searchable(query).trim().split(/\s+/).filter(Boolean);
  return accounts
    .filter(
      (account) =>
        (status === "all" ||
          (status === "disabled" ? account.disabled : !account.disabled)) &&
        (role === "all" || account.admin === (role === "admin")) &&
        words.every((word) =>
          searchable(`${account.name} ${account.email}`).includes(word),
        ),
    )
    .sort(
      (a, b) =>
        collator.compare(
          sort === "email" ? a.email : a.name,
          sort === "email" ? b.email : b.name,
        ) ||
        collator.compare(a.email, b.email) ||
        a.id.localeCompare(b.id),
    );
}

export function accountInput(account: AccountInput): AccountInput {
  return {
    name: account.name.trim(),
    email: account.email.trim().toLowerCase(),
    admin: account.admin,
    disabled: account.disabled,
    revision: account.revision,
  };
}
export function accountChanges(before: AccountInput, draft: AccountInput) {
  const after = accountInput(draft);
  const changes: { field: string; before: string; after: string }[] = [];
  if (before.name !== after.name)
    changes.push({ field: uiText("Name"), before: before.name, after: after.name });
  if (before.email !== after.email)
    changes.push({ field: uiText("E-Mail"), before: before.email, after: after.email });
  if (before.admin !== after.admin)
    changes.push({
      field: uiText("Instanzrolle"),
      before: before.admin ? "Administration" : uiText("Mitglied"),
      after: after.admin ? "Administration" : uiText("Mitglied"),
    });
  if (before.disabled !== after.disabled)
    changes.push({
      field: uiText("Kontostatus"),
      before: before.disabled ? uiText("Deaktiviert") : uiText("Aktiv"),
      after: after.disabled ? uiText("Deaktiviert") : uiText("Aktiv"),
    });
  return changes;
}
export function accountSessionsEnd(before: AccountInput, draft: AccountInput) {
  const after = accountInput(draft);
  return (
    before.email !== after.email ||
    before.admin !== after.admin ||
    after.disabled
  );
}
