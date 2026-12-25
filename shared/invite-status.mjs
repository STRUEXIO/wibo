import { uiText } from "./i18n.mjs";
export const guestStatusLabels = {
  get active() { return uiText("Aktiv"); },
  get expiring7() { return uiText("Ablauf binnen 7 Tagen"); },
  get expiring30() { return uiText("Ablauf binnen 30 Tagen"); },
  get expired() { return uiText("Abgelaufen"); },
  get all() { return uiText("Alle"); },
};
export const guestExpiryWindows = { expiring7: 7, expiring30: 30 };
export function matchesGuestStatus(expires, status, now) {
  if (status === "all") return true;
  if (status === "expired") return expires <= now;
  if (status === "active") return expires > now;
  const days = guestExpiryWindows[status];
  return !!days && expires > now && expires <= now + days * 86400000;
}
export function guestExpiryStatus(expires, now) {
  if (expires <= now) return uiText("Abgelaufen");
  if (expires <= now + 86400000) return uiText("Läuft binnen 24 Std. ab");
  if (expires <= now + 7 * 86400000) return uiText("Läuft binnen 7 Tagen ab");
  return uiText("Aktiv");
}
