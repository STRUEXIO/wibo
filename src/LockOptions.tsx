import { LockKeyhole, Move, Unlock } from "lucide-react";
import type { Item } from "./model";

export function LockOptions({
  items,
  busy,
  onChange,
}: {
  items: Item[];
  busy: boolean;
  onChange: (lock: NonNullable<Item["lock"]>) => void;
}) {
  return (
    <div className="lock-options">
      {(
        [
          ["none", "Frei bearbeiten", "Bewegen und Inhalt ändern", Unlock],
          [
            "position",
            "Nur verschieben",
            "Inhalt und Größe bleiben geschützt",
            Move,
          ],
          [
            "all",
            "Vollständig sperren",
            "Auch Verschieben verhindern",
            LockKeyhole,
          ],
        ] as const
      ).map(([value, label, hint, Icon]) => (
        <button
          key={value}
          disabled={busy || !items.length}
          aria-pressed={
            items.length > 0 &&
            items.every((item) => (item.lock ?? "none") === value)
          }
          onClick={() => onChange(value)}
        >
          <Icon size={18} />
          <span>
            {label}
            <small>{hint}</small>
          </span>
        </button>
      ))}
    </div>
  );
}
