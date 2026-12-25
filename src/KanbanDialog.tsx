import { useState } from "react";
import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import { Dialog } from "./Dialog";
import type { Item } from "./model";
import { KANBAN_MAX_COLUMNS, type KanbanColumn } from "./kanban";

const suggestions = ["Offen", "In Arbeit", "Erledigt"];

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
        : suggestions.map((title) => ({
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
      title={existing ? "Kanban-Spalten" : "Rahmen als Kanban nutzen"}
      busy={false}
      onClose={onClose}
    >
      <form
        className="kanban-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            if (columns.some((c) => !c.title.trim()))
              throw new Error("Bitte jeder Spalte einen Namen geben.");
            onApply(
              columns.map(({ id, title, limit }) => ({ id, title, limit })),
            );
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <p className="muted">
          Notizen und Formen, die in eine Spalte gezogen werden, ordnen sich
          automatisch untereinander an. Die Reihenfolge ergibt sich aus der
          Ablagehöhe. Karten gelöschter Spalten wandern in die Spalte links
          daneben. Ein Limit (WIP) markiert eine Spalte rot, sobald mehr Karten
          darin liegen.
        </p>
        <ol className="kanban-columns">
          {columns.map((column, index) => (
            <li key={column.id}>
              <input
                aria-label={`Name der Spalte ${index + 1}`}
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
                placeholder="Limit"
                title="Höchstzahl Karten (WIP-Limit), leer = ohne"
                aria-label={`Höchstzahl Karten in Spalte ${index + 1}`}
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
                {column.count === 1 ? "1 Karte" : `${column.count} Karten`}
              </small>
              <button
                type="button"
                aria-label={`Spalte ${index + 1} nach links`}
                title="Nach links"
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowLeft size={16} />
              </button>
              <button
                type="button"
                aria-label={`Spalte ${index + 1} nach rechts`}
                title="Nach rechts"
                disabled={index === columns.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                aria-label={`Spalte ${index + 1} entfernen`}
                title="Entfernen"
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
              { id: crypto.randomUUID(), title: "Neue Spalte", count: 0 },
            ])
          }
        >
          <Plus size={16} /> Spalte hinzufügen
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
              title="Spalten entfernen, Karten bleiben liegen"
            >
              Kanban aufheben
            </button>
          )}
          <button type="button" onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" className="primary">
            Übernehmen
          </button>
        </div>
      </form>
    </Dialog>
  );
}
