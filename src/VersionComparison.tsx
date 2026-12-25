import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import type { Scene } from "./model";
import type { SavedVersion } from "../shared/versions.mjs";
import { labels } from "./geometry";
import {
  changeLabels,
  compareVersionScenes,
  findVersionChanges,
  type ChangeKind,
} from "./version-comparison";

type Snapshot = {
  version: SavedVersion & { scene: Scene };
  board: { title: string; updated: number | string; scene: Scene };
  capturedAt: number;
};
function Value({ value }: { value: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <pre>
        {expanded ? value : value.slice(0, 600)}
        {!expanded && value.length > 600 ? "…" : ""}
      </pre>
      {value.length > 600 && (
        <button type="button" onClick={() => setExpanded(!expanded)}>
          {expanded ? uiText("Text kürzen") : uiText("Vollständigen Wert anzeigen")}
        </button>
      )}
    </>
  );
}
export function VersionComparison({
  boardId,
  versionId,
  onClose,
}: {
  boardId: string;
  versionId: string;
  onClose: () => void;
}) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0),
    [query, setQuery] = useState("");
  const [kind, setKind] = useState<ChangeKind | "all" | "differences">(
      "differences",
    ),
    [limit, setLimit] = useState(20);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const abort = new AbortController();
    let alive = true,
      timedOut = false;
    setLoading(true);
    setError("");
    setSnapshot(undefined);
    setLimit(20);
    const timer = setTimeout(() => {
      timedOut = true;
      abort.abort();
    }, 20000);
    const base = `/boards/${encodeURIComponent(boardId)}`;
    void Promise.all([
      api<Snapshot["version"]>(
        `${base}/versions/${encodeURIComponent(versionId)}`,
        "GET",
        undefined,
        { signal: abort.signal },
      ),
      api<Snapshot["board"]>(base, "GET", undefined, { signal: abort.signal }),
    ])
      .then(([version, board]) => {
        if (alive) setSnapshot({ version, board, capturedAt: Date.now() });
      })
      .catch((failure) => {
        if (alive)
          setError(
            timedOut
              ? uiText("Der Vergleich konnte nicht rechtzeitig geladen werden. Bitte erneut versuchen.")
              : failure.message,
          );
      })
      .finally(() => {
        clearTimeout(timer);
        if (alive) {
          setLoading(false);
          requestAnimationFrame(() => search.current?.focus());
        }
      });
    return () => {
      alive = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [boardId, versionId, attempt]);
  const rows = useMemo(
    () =>
      snapshot
        ? compareVersionScenes(snapshot.version.scene, snapshot.board.scene)
        : [],
    [snapshot],
  );
  const results = useMemo(
    () => findVersionChanges(rows, query, kind),
    [rows, query, kind],
  );
  const counts = Object.fromEntries(
    Object.keys(changeLabels).map((key) => [
      key,
      rows.filter((row) => row.kind === key).length,
    ]),
  );
  return (
    <section
      className="version-comparison"
      aria-label={uiText("Vergleich mit dem gespeicherten Board")}
    >
      <h3>{uiText("Was hat sich seit diesem Stand geändert?")}</h3>
      <p>
        {uiText("Verglichen wird mit dem zuletzt auf dem Server gespeicherten Board. Noch nicht gespeicherte Änderungen und offene Entwürfe sind nicht enthalten. Die Anzeige bleibt bis zum ausdrücklichen Aktualisieren unverändert.")}
      </p>
      <div className="actions">
        <button type="button" onClick={onClose}>
          {uiText("Zurück zur Standvorschau")}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => setAttempt((n) => n + 1)}
        >
          {loading ? uiText("Vergleich wird geladen …") : uiText("Vergleich aktualisieren")}
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {snapshot && (
        <>
          <p className="version-comparison-times">
            {uiText("Vorher: „")}{snapshot.version.title}“ ·{" "}
            {new Date(snapshot.version.created).toLocaleString(uiLocale())}
            <br />
            {uiText("Nachher: „")}{snapshot.board.title}{uiText("“ · gespeichert")}{" "}
            {new Date(Number(snapshot.board.updated)).toLocaleString(uiLocale())}
            <br />
            {uiText("Abgerufen:")} {new Date(snapshot.capturedAt).toLocaleString(uiLocale())}
          </p>
          <p role="status">
            {counts.added} {uiText("hinzugefügt ·")} {counts.removed} {uiText("entfernt ·")}{" "}
            {counts.changed} {uiText("geändert ·")} {counts.unchanged} {uiText("unverändert")}
          </p>
          <label>
            {uiText("Änderungen durchsuchen")}
            <input
              ref={search}
              type="search"
              maxLength={200}
              placeholder={uiText("Alter oder neuer Text, Typ, Eigenschaft …")}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(20);
              }}
            />
          </label>
          <label>
            {uiText("Änderungsart")}
            <select
              value={kind}
              onChange={(event) => {
                setKind(
                  event.target.value as ChangeKind | "all" | "differences",
                );
                setLimit(20);
              }}
            >
              <option value="differences">
                {uiText("Alle Änderungen (")}{rows.length - counts.unchanged})
              </option>
              <option value="all">{uiText("Alle Objekte (")}{rows.length})</option>
              {Object.entries(changeLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label} ({counts[key]})
                </option>
              ))}
            </select>
          </label>
          <p role="status">
            {uiText("Angezeigt:")} {Math.min(limit, results.length)} / {results.length}
          </p>
          {!results.length && (
            <p>{uiText("Keine passenden Objekte. Suche oder Änderungsart anpassen.")}</p>
          )}
          <ol className="version-change-list" aria-label={uiText("Objektänderungen")}>
            {results.slice(0, limit).map((row) => (
              <li key={`${snapshot.capturedAt}:${row.id}`}>
                <details>
                  <summary>
                    <strong>
                      {uiText("Objekt")} {row.number} ·{" "}
                      {labels[(row.after || row.before)!.type]}
                    </strong>
                    <span>
                      {changeLabels[row.kind]}
                      {row.fields.length
                        ? ` · ${row.fields.length} ${row.fields.length === 1 ? uiText("Eigenschaft") : uiText("Eigenschaften")}`
                        : ""}
                    </span>
                    <span>
                      {(
                        (row.after || row.before)!.text || uiText("Ohne Beschriftung")
                      ).slice(0, 150)}
                    </span>
                  </summary>
                  <div className="version-change-pair">
                    <div>
                      <h4>{uiText("Vorher")}</h4>
                      {row.before ? (
                        <>
                          <small>{labels[row.before.type]}</small>
                          <Value
                            value={row.before.text || uiText("Ohne Beschriftung")}
                          />
                        </>
                      ) : (
                        <p>{uiText("Nicht vorhanden")}</p>
                      )}
                    </div>
                    <div>
                      <h4>{uiText("Nachher")}</h4>
                      {row.after ? (
                        <>
                          <small>{labels[row.after.type]}</small>
                          <Value
                            value={row.after.text || uiText("Ohne Beschriftung")}
                          />
                        </>
                      ) : (
                        <p>{uiText("Nicht vorhanden")}</p>
                      )}
                    </div>
                  </div>
                  {!!row.fields.length && (
                    <div className="version-change-fields">
                      {row.fields.map((field) => (
                        <div key={field.label}>
                          <h4>{field.label}</h4>
                          <div className="version-change-pair">
                            <div>
                              <small>{uiText("Vorher")}</small>
                              <Value value={field.before} />
                            </div>
                            <div>
                              <small>{uiText("Nachher")}</small>
                              <Value value={field.after} />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {row.kind === "unchanged" && (
                    <p>
                      {uiText("Keine Unterschiede in den verglichenen Objekteigenschaften.")}
                    </p>
                  )}
                </details>
              </li>
            ))}
          </ol>
          {results.length > limit && (
            <button type="button" onClick={() => setLimit((n) => n + 20)}>
              {uiText("Weitere Objekte anzeigen")}
            </button>
          )}
          <small>
            {uiText("Der Vergleich ordnet Objekte über ihre Kennung zu. Kopien zählen als neue Objekte. Verglichen werden gespeicherte Eigenschaften und die relative Reihenfolge gemeinsamer Objekte, keine Bildpixel oder automatisch veränderten Verbindungswege. Kommentare, Dateien und Workshopzustände sind nicht enthalten.")}
          </small>
        </>
      )}
    </section>
  );
}
