import { useState } from "react";
import { guestDurations, maxGuestDays } from "../shared/invite-duration.mjs";
export function GuestDuration({
  hours,
  onChange,
  disabled,
  label = "Gültigkeit",
}: {
  hours: number;
  onChange: (hours: number) => void;
  disabled: boolean;
  label?: string;
}) {
  const [custom, setCustom] = useState(
    !guestDurations.some((option) => option.value === hours),
  );
  return (
    <>
      <label>
        {label}
        <select
          value={custom ? "custom" : hours}
          disabled={disabled}
          onChange={(e) => {
            const own = e.target.value === "custom";
            setCustom(own);
            onChange(
              own
                ? Math.max(1, Math.ceil(hours / 24)) * 24
                : Number(e.target.value),
            );
          }}
        >
          {guestDurations.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
          <option value="custom">Eigene Dauer …</option>
        </select>
      </label>
      {custom && (
        <label>
          Dauer in Tagen
          <input
            type="number"
            min={1}
            max={maxGuestDays}
            step={1}
            required
            disabled={disabled}
            value={Number.isFinite(hours) ? hours / 24 : ""}
            onChange={(e) =>
              onChange(
                e.target.value === "" ? NaN : Number(e.target.value) * 24,
              )
            }
          />
          <small>
            1 bis {maxGuestDays.toLocaleString("de-DE")} Tage ab Erstellung oder
            Ersetzen.
          </small>
        </label>
      )}
    </>
  );
}
