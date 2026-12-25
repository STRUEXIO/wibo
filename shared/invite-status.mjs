export const guestStatusLabels = {
  active: "Aktiv",
  expiring7: "Ablauf binnen 7 Tagen",
  expiring30: "Ablauf binnen 30 Tagen",
  expired: "Abgelaufen",
  all: "Alle",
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
  if (expires <= now) return "Abgelaufen";
  if (expires <= now + 86400000) return "Läuft binnen 24 Std. ab";
  if (expires <= now + 7 * 86400000) return "Läuft binnen 7 Tagen ab";
  return "Aktiv";
}
