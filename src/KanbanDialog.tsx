import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import { Dialog } from "./Dialog";
import type { Item } from "./model";
import { KANBAN_MAX_COLUMNS, type KanbanColumn } from "./kanban";

const suggestions = () => [uiText("Offen"), uiText("In Arbeit"), uiText("Erledigt")];

/** Edit (or create) the columns of a kanban frame. */
export default function KanbanDialog({
  frame,
  cardCounts,
  onClose,
  onApply,
}: {
  frame: Item;
  cardCounts: number[];
  onClose: () => void;
  onApply: (columns: KanbanColumn[] | null) => void;
}) {
  const existing = !!frame.kanbanColumns?.length;
  const [columns, setColumns] = useState<(KanbanColumn & { count: number })[]>(
    () =>
      existing
        ? frame.kanbanColumns!.map((c, i) => ({
            ...c,
            count: cardCounts[i] ?? 0,
          }))
        : suggestions().map((title) => ({
            id: crypto.randomUUID(),
            title,
            count: 0,
          })),
  );
  const [error, setError] = useState("");
  const move = (index: number, by: number) => {
    const next = [...columns];
    const [entry] = next.splice(index, 1);
    next.splice(index + by, 0, entry);
    setColumns(next);
  };
  return (
    <Dialog
      title={existing ? uiText("Kanban-Spalten") : uiText("Rahmen als Kanban nutzen")}
      busy={false}
      onClose={onClose}
    >
      <form
        className="kanban-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            if (columns.some((c) => !c.title.trim()))
              throw new Error(uiText("Bitte jeder Spalte einen Namen geben."));
            onApply(
              columns.map(({ id, title, limit }) => ({ id, title, limit })),
            );
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <p className="muted">
          {uiText("Notizen und Formen, die in eine Spalte gezogen werden, ordnen sich automatisch untereinander an. Die Reihenfolge ergibt sich aus der Ablagehöhe. Karten gelöschter Spalten wandern in die Spalte links daneben. Ein Limit (WIP) markiert eine Spalte rot, sobald mehr Karten darin liegen.")}
        </p>
        <ol className="kanban-columns">
          {columns.map((column, index) => (
            <li key={column.id}>
              <input
                aria-label={uiText("Name der Spalte {0}", index + 1)}
                value={column.title}
                maxLength={80}
                onChange={(e) =>
                  setColumns(
                    columns.map((c) =>
                      c.id === column.id ? { ...c, title: e.target.value } : c,
                    ),
                  )
                }
              />
              <input
                className="kanban-limit"
                type="number"
                min={1}
                max={999}
                placeholder={uiText("Limit")}
                title={uiText("Höchstzahl Karten (WIP-Limit), leer = ohne")}
                aria-label={uiText("Höchstzahl Karten in Spalte {0}", index + 1)}
                value={column.limit ?? ""}
                onChange={(e) =>
                  setColumns(
                    columns.map((c) =>
                      c.id === column.id
                        ? {
                            ...c,
                            limit: e.target.value
                              ? Math.max(
                                  1,
                                  Math.min(
                                    999,
                                    Math.round(Number(e.target.value)),
                                  ),
                                )
                              : undefined,
                          }
                        : c,
                    ),
                  )
                }
              />
              <small
                className={
                  column.limit && column.count > column.limit
                    ? "error"
                    : "muted"
                }
              >
                {column.count === 1 ? uiText("1 Karte") : uiText("{0} Karten", column.count)}
              </small>
              <button
                type="button"
                aria-label={uiText("Spalte {0} nach links", index + 1)}
                title={uiText("Nach links")}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowLeft size={16} />
              </button>
              <button
                type="button"
                aria-label={uiText("Spalte {0} nach rechts", index + 1)}
                title={uiText("Nach rechts")}
                disabled={index === columns.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                aria-label={uiText("Spalte {0} entfernen", index + 1)}
                title={uiText("Entfernen")}
                disabled={columns.length === 1}
                onClick={() =>
                  setColumns(columns.filter((c) => c.id !== column.id))
                }
              >
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          disabled={columns.length >= KANBAN_MAX_COLUMNS}
          onClick={() =>
            setColumns([
              ...columns,
              { id: crypto.randomUUID(), title: uiText("Neue Spalte"), count: 0 },
            ])
          }
        >
          <Plus size={16} /> {uiText("Spalte hinzufügen")}
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          {existing && (
            <button
              type="button"
              onClick={() => onApply(null)}
              title={uiText("Spalten entfernen, Karten bleiben liegen")}
            >
              {uiText("Kanban aufheben")}
            </button>
          )}
          <button type="button" onClick={onClose}>
            {uiText("Abbrechen")}
          </button>
          <button type="submit" className="primary">
            {uiText("Übernehmen")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
