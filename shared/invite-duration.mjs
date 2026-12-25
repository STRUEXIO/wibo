export const maxGuestDays = 3650;
export const guestDurations = [
  { value: 1, label: "1 Stunde" },
  { value: 24, label: "1 Tag" },
  { value: 168, label: "7 Tage" },
  { value: 720, label: "30 Tage" },
  { value: 2160, label: "90 Tage" },
  { value: 8760, label: "365 Tage" },
];
export function guestDurationLabel(hours) {
  return (
    guestDurations.find((option) => option.value === hours)?.label ||
    (hours % 24 === 0 ? `${hours / 24} Tage` : `${hours} Stunden`)
  );
}
