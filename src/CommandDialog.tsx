import { uiText } from "../shared/i18n.mjs";
import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { findCommands, stepCommand, type BoardCommand } from "./board-commands";

export default function CommandDialog({
  commands,
  onChoose,
  onClose,
}: {
  commands: BoardCommand[];
  onChoose: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(""),
    [active, setActive] = useState<string>();
  const list = useRef<HTMLDivElement>(null),
    listId = useId();
  const results = findCommands(commands, query);
  const current =
    results.find((c) => c.id === active && !c.disabledReason) ||
    results.find((c) => !c.disabledReason);
  const optionId = (id: string) => `${listId}-${id.replace(":", "-")}`;
  useEffect(() => {
    if (current)
      document
        .getElementById(optionId(current.id))
        ?.scrollIntoView({ block: "nearest" });
  }, [current?.id]);
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Schnellaktionen")} busy={false} onClose={onClose}>
        <div className="command-dialog">
          <label>
            {uiText("Aktion suchen")}
            <input
              role="combobox"
              aria-autocomplete="list"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={current ? optionId(current.id) : undefined}
              placeholder={uiText("Zum Beispiel: Ebenen, Raster, Stift …")}
              maxLength={200}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(undefined);
                list.current?.scrollTo({ top: 0 });
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive(
                    stepCommand(
                      results,
                      current?.id,
                      e.key === "ArrowDown" ? 1 : -1,
                    ),
                  );
                } else if (e.key === "Home" || e.key === "End") {
                  if (!e.ctrlKey && !e.metaKey) return;
                  e.preventDefault();
                  setActive(
                    stepCommand(results, undefined, e.key === "Home" ? 1 : -1),
                  );
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (current) onChoose(current.id);
                }
              }}
            />
          </label>
          <small>
            {uiText("Pfeiltasten wählen · Enter ausführen · Esc schließen. Strg/Cmd+K öffnet diesen Schnellzugriff außerhalb von Texteingaben.")}
          </small>
          <output aria-live="polite">
            {results.length} {results.length === 1 ? uiText("Aktion") : uiText("Aktionen")} ·{" "}
            {results.filter((c) => !c.disabledReason).length} {uiText("verfügbar")}
          </output>
          <div
            ref={list}
            id={listId}
            role="listbox"
            aria-label={uiText("Boardaktionen")}
            className="command-results"
          >
            {results.map((command) => (
              <div
                key={command.id}
                id={optionId(command.id)}
                role="option"
                aria-selected={current?.id === command.id}
                aria-disabled={!!command.disabledReason}
                className={`command-option${command.disabledReason ? " unavailable" : ""}`}
                onPointerMove={() => {
                  if (!command.disabledReason) setActive(command.id);
                }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (!command.disabledReason) onChoose(command.id);
                }}
              >
                <span>
                  <strong>{command.title}</strong>
                  <small>{command.disabledReason || command.section}</small>
                </span>
                {command.shortcut && <kbd>{command.shortcut}</kbd>}
              </div>
            ))}
          </div>
          {!results.length && (
            <p>{uiText("Keine passende Aktion. Versuche einen anderen Suchbegriff.")}</p>
          )}
          <button
            type="button"
            className="primary"
            disabled={!current}
            onClick={() => current && onChoose(current.id)}
          >
            {current ? uiText("Ausführen: {0}", current.title) : uiText("Keine Aktion verfügbar")}
          </button>
        </div>
      </Dialog>
    </div>
  );
}
