export type GuestStatus =
  "active" | "expiring7" | "expiring30" | "expired" | "all";
export const guestStatusLabels: Record<GuestStatus, string>;
export const guestExpiryWindows: Partial<Record<GuestStatus, number>>;
export function matchesGuestStatus(
  expires: number,
  status: GuestStatus,
  now: number,
): boolean;
export function guestExpiryStatus(expires: number, now: number): string;
