import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { AtSign, X } from "lucide-react";
import { api } from "./api";
type Person = { id: string; name: string };
export function MentionPicker({
  boardId,
  body,
  mentions,
  onChange,
  disabled = false,
}: {
  boardId: string;
  body: string;
  mentions: string[];
  onChange: (body: string, mentions: string[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    [people, setPeople] = useState<Person[]>([]),
    [known, setKnown] = useState<Person[]>([]),
    [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (body.endsWith("@")) {
      setQuery("");
      setOpen(true);
    }
  }, [body]);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setError("");
    const timer = setTimeout(() => {
      void api<Person[]>(
        `/boards/${boardId}/mention-candidates?q=${encodeURIComponent(query)}&selected=${encodeURIComponent(mentions.join(","))}`,
        "GET",
        undefined,
        { signal: controller.signal },
      )
        .then((rows) => {
          setPeople(rows);
          setKnown((previous) => [
            ...previous.filter((p) => !rows.some((r) => r.id === p.id)),
            ...rows,
          ]);
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(e.message);
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, boardId]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  return (
    <div
      className="mention-picker"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          e.currentTarget.closest("form")?.querySelector("textarea")?.focus();
        }
      }}
    >
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <AtSign size={17} /> {uiText("Person erwähnen")}{" "}
        {mentions.length ? `(${mentions.length})` : ""}
      </button>
      {open && (
        <div className="mention-options">
          <label>
            {uiText("Person suchen")}
            <input
              ref={input}
              type="search"
              value={query}
              maxLength={100}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <small>
            {uiText("Nur Konten mit Zugriff auf dieses Board. Die ausgewählten Personen werden benachrichtigt; ein nur getippter Name genügt nicht.")}
          </small>
          {mentions.map((id) => (
            <button
              type="button"
              key={id}
              disabled={disabled}
              onClick={() =>
                onChange(
                  body,
                  mentions.filter((x) => x !== id),
                )
              }
            >
              <X size={14} />
              {known.find((p) => p.id === id)?.name ||
                uiText("Ausgewählte Person {0}", id.slice(0, 6))}{" "}
              {uiText("entfernen")}
            </button>
          ))}
          {people
            .filter((p) => !mentions.includes(p.id))
            .map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={disabled || mentions.length >= 20}
                onClick={(e) => {
                  const field = e.currentTarget
                    .closest("form")
                    ?.querySelector("textarea");
                  const text = body.endsWith("@") ? body.slice(0, -1) : body;
                  const next = `${text}${text && !text.endsWith(" ") ? " " : ""}@${p.name} `;
                  if (next.length > 2000) {
                    setError(
                      uiText("Der Beitrag darf höchstens 2.000 Zeichen enthalten."),
                    );
                    return;
                  }
                  onChange(next, [...mentions, p.id]);
                  setOpen(false);
                  requestAnimationFrame(() => field?.focus());
                }}
              >
                {p.name}
                {people.some(
                  (other) => other.id !== p.id && other.name === p.name,
                ) && <small> · {p.id.slice(0, 6)}</small>}
              </button>
            ))}
          {!people.length && !error && (
            <small>{uiText("Keine passenden Personen gefunden.")}</small>
          )}
        </div>
      )}
    </div>
  );
}
