import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import {
  Search,
  StickyNote,
  Frame,
  Paperclip,
  MessageSquare,
  LayoutDashboard,
  Table2,
} from "lucide-react";
import { api } from "./api";

type Hit = {
  kind: "object" | "frame" | "file" | "comment";
  type?: string;
  id: string | null;
  text: string;
  resolved?: boolean;
};
type Result = {
  board: {
    id: string;
    title: string;
    teamId: string;
    teamName: string;
    updated: number;
  };
  titleMatch: boolean;
  hits: Hit[];
  count: number;
};
type Response = {
  query: string;
  total: number;
  boards: Result[];
  more: boolean;
};

const icons = {
  object: StickyNote,
  frame: Frame,
  file: Paperclip,
  comment: MessageSquare,
};
const labels = {
  get object() { return uiText("Objekt"); },
  get frame() { return uiText("Bereich"); },
  get file() { return uiText("Datei"); },
  get comment() { return uiText("Kommentar"); },
};

/** Marks every occurrence of the query inside a hit text. */
function Marked({ text, query }: { text: string; query: string }) {
  const lower = text.toLowerCase(),
    needle = query.toLowerCase(),
    parts: React.ReactNode[] = [];
  let at = 0;
  for (let next = lower.indexOf(needle); next >= 0 && needle;) {
    parts.push(text.slice(at, next));
    parts.push(
      <mark key={next}>{text.slice(next, next + needle.length)}</mark>,
    );
    at = next + needle.length;
    next = lower.indexOf(needle, at);
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

export function SearchPage({
  teamId,
  teamName,
  onOpen,
}: {
  teamId: string;
  teamName?: string;
  onOpen: (boardId: string, objectId?: string) => void;
}) {
  const [query, setQuery] = useState(""),
    [scope, setScope] = useState<"team" | "all">("all"),
    [result, setResult] = useState<Response>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const latest = useRef(0);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResult(undefined);
      setError("");
      return;
    }
    const ticket = ++latest.current;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const params = new URLSearchParams({ q });
        if (scope === "team" && teamId) params.set("team", teamId);
        const next = await api<Response>("/search?" + params);
        if (ticket === latest.current) {
          setResult(next);
          setError("");
        }
      } catch (e) {
        if (ticket === latest.current) setError((e as Error).message);
      } finally {
        if (ticket === latest.current) setBusy(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, scope, teamId]);
  return (
    <section className="search-page">
      <h1>
        <Search size={26} /> {uiText("Suche")}
      </h1>
      <form
        className="search-bar"
        role="search"
        onSubmit={(e) => e.preventDefault()}
      >
        <input
          type="search"
          autoFocus
          value={query}
          maxLength={100}
          placeholder={uiText("Notizen, Texte, Bereiche, Kommentare und Dateien durchsuchen …")}
          aria-label={uiText("Suchbegriff")}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label={uiText("Suchbereich")}
          value={scope}
          onChange={(e) => setScope(e.target.value as "team" | "all")}
        >
          <option value="all">{uiText("Alle meine Teams")}</option>
          {teamId && (
            <option value="team">{uiText("Nur")} {teamName || uiText("dieses Team")}</option>
          )}
        </select>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="muted" role="status">
        {query.trim().length < 2
          ? uiText("Mindestens zwei Zeichen eingeben.")
          : busy && !result
            ? uiText("Suche läuft …")
            : result
              ? result.boards.length
                ? uiText("{0} Treffer auf {1}{2} Boards", result.total, result.boards.length, result.more ? "+" : "")
                : uiText("Keine Treffer.")
              : ""}
      </p>
      {result && (
        <ul className="search-results">
          {result.boards.map((r) => (
            <li key={r.board.id}>
              <button
                className="search-board"
                onClick={() => onOpen(r.board.id)}
              >
                <LayoutDashboard size={18} aria-hidden="true" />
                <strong>
                  <Marked text={r.board.title} query={result.query} />
                </strong>
                <span className="muted">
                  {r.board.teamName}
                  {r.count > r.hits.length && uiText(" · {0} Treffer", r.count)}
                </span>
              </button>
              {r.hits.length > 0 && (
                <ul>
                  {r.hits.map((hit, i) => {
                    const Icon =
                      hit.type === "table" ? Table2 : icons[hit.kind];
                    return (
                      <li key={i}>
                        <button
                          onClick={() =>
                            onOpen(
                              r.board.id,
                              hit.kind === "file"
                                ? undefined
                                : hit.id || undefined,
                            )
                          }
                        >
                          <Icon
                            size={16}
                            aria-label={
                              hit.type === "table"
                                ? uiText("Tabelle")
                                : labels[hit.kind]
                            }
                          />
                          <span>
                            <Marked
                              text={hit.text || uiText("(ohne Text)")}
                              query={result.query}
                            />
                          </span>
                          {hit.resolved && (
                            <small className="muted">{uiText("erledigt")}</small>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
