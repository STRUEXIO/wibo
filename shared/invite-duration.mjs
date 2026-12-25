import { uiText } from "./i18n.mjs";
export const maxGuestDays = 3650;
export const guestDurations = [
  { value: 1, get label() { return uiText("1 Stunde"); } },
  { value: 24, get label() { return uiText("1 Tag"); } },
  { value: 168, get label() { return uiText("7 Tage"); } },
  { value: 720, get label() { return uiText("30 Tage"); } },
  { value: 2160, get label() { return uiText("90 Tage"); } },
  { value: 8760, get label() { return uiText("365 Tage"); } },
];
export function guestDurationLabel(hours) {
  return (
    guestDurations.find((option) => option.value === hours)?.label ||
    (hours % 24 === 0 ? uiText("{0} Tage", hours / 24) : uiText("{0} Stunden", hours))
  );
}
