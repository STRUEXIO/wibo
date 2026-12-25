import { uiText } from "../shared/i18n.mjs";
import { useMemo, useState } from "react";
import {
  bindingSides,
  connectionTargets,
  connectionTargetLabel,
} from "./connection-edit";
import type { Item } from "./model";

export function ConnectionTarget({
  items,
  name,
  binding,
  onChange,
}: {
  items: Item[];
  name: "Start" | "Ende";
  binding: Item["startBinding"];
  onChange: (binding: NonNullable<Item["startBinding"]>) => void;
}) {
  const [query, setQuery] = useState("");
  const targets = useMemo(
    () => connectionTargets(items, query, binding?.id),
    [items, query, binding?.id],
  );
  return (
    <div className="connection-target">
      <label>
        {uiText(name)}{uiText(": Ziel suchen")}
        <input
          type="search"
          value={query}
          placeholder={uiText("Text oder Objekttyp …")}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <label>
        {uiText(name)}{uiText(": Zielobjekt")}
        <select
          value={binding?.id ?? ""}
          onChange={(event) =>
            onChange({
              id: event.target.value,
              side: binding?.side ?? (name === "Start" ? "right" : "left"),
            })
          }
        >
          <option value="" disabled>
            {uiText("Bitte Objekt auswählen")}
          </option>
          {binding?.id && !targets.selected && (
            <option value={binding.id} disabled>
              {uiText("Ziel nicht mehr verfügbar")}
            </option>
          )}
          {targets.options.map((item) => (
            <option key={item.id} value={item.id}>
              {connectionTargetLabel(item)}
            </option>
          ))}
        </select>
      </label>
      <small>
        {targets.count} {uiText("passende Objekte")}
        {targets.count > 80
          ? uiText(" · zuerst 80 angezeigt, bitte Suche eingrenzen")
          : ""}
        {targets.retained ? uiText(" · gewähltes Ziel zusätzlich angezeigt") : ""}
      </small>
      <label>
        {uiText(name)}{uiText(": Zielseite")}
        <select
          value={binding?.side ?? (name === "Start" ? "right" : "left")}
          disabled={!binding?.id}
          onChange={(event) =>
            onChange({
              id: binding!.id,
              side: event.target.value as NonNullable<
                Item["startBinding"]
              >["side"],
            })
          }
        >
          {Object.entries(bindingSides).map(([side, label]) => (
            <option key={side} value={side}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
