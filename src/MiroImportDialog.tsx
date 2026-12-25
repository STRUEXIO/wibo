import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import { Dialog } from "./Dialog";
import { api } from "./api";

type Result = {
  id: string;
  title: string;
  objects: number;
  images: number;
  missingImages: number;
  skipped: Record<string, number>;
};
const skippedNames: Record<string, string> = {
  get embed() { return uiText("eingebettete Inhalte"); },
  get document() { return uiText("Dokumente"); },
  get connector() { return uiText("Verbindungen ohne Ziel"); },
  get mindmap_node() { return uiText("Mindmap-Knoten"); },
};

/** Import a Miro board through Miro's API with a personal token. */
export function MiroImportDialog({
  teamId,
  onClose,
  onImported,
}: {
  teamId: string;
  onClose: () => void;
  onImported: (id: string, summary: string) => void;
}) {
  const [board, setBoard] = useState(""),
    [token, setToken] = useState(""),
    [title, setTitle] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Dialog title={uiText("Board aus Miro importieren")} busy={busy} onClose={onClose}>
      <form
        className="miro-import"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          api<Result>(
            `/teams/${encodeURIComponent(teamId)}/boards/import/miro`,
            "POST",
            {
              board: board.trim(),
              token: token.trim(),
              ...(title.trim() ? { title: title.trim() } : {}),
            },
          )
            .then((r) => {
              const skipped = Object.entries(r.skipped)
                .map(([k, n]) => `${n} ${skippedNames[k] ?? k}`)
                .join(", ");
              onImported(
                r.id,
                uiText("„{0}“ importiert: {1} Objekte, {2} Bilder", r.title, r.objects, r.images) +
                  (r.missingImages
                    ? uiText(" ({0} Bilder als Platzhalter)", r.missingImages)
                    : "") +
                  (skipped ? uiText(". Nicht übernommen: {0}.", skipped) : "."),
              );
            })
            .catch((err) => setError((err as Error).message))
            .finally(() => setBusy(false));
        }}
      >
        <p className="muted">
          {uiText("Übernommen werden Notizzettel (mit Farbe), Texte, Formen, Rahmen, Karten, Verbindungen mit Beschriftung und Bilder. Eingebettete Inhalte, Kommentare und Abstimmungen bleiben in Miro.")}
        </p>
        <label>
          {uiText("Link zum Miro-Board")}
          <input
            required
            value={board}
            placeholder="https://miro.com/app/board/uXjV…=/"
            onChange={(e) => setBoard(e.target.value)}
          />
        </label>
        <label>
          {uiText("Miro-Zugriffstoken")}
          <input
            required
            type="password"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
          <small>
            {uiText("In Miro unter Profil → Einstellungen → Ihre Apps eine App anlegen, Berechtigung")} <code>boards:read</code> {uiText("wählen, „App installieren und OAuth-Token abrufen“. Das Token wird nur für diesen Import verwendet und nicht gespeichert.")}
          </small>
        </label>
        <label>
          {uiText("Titel in WiBo (optional)")}
          <input
            value={title}
            maxLength={120}
            placeholder={uiText("Name aus Miro übernehmen")}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <details>
          <summary>{uiText("Aus Mural übernehmen")}</summary>
          <p className="muted">
            {uiText("In Mural die Notizen als CSV exportieren und im Board über „+ → Notizen aus Text / Tabelle“ (CSV) einfügen. Das ganze Mural lässt sich zusätzlich als PDF exportieren und über „+ → PDF einfügen“ als Hintergrund übernehmen.")}
          </p>
        </details>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="button" disabled={busy} onClick={onClose}>
            {uiText("Abbrechen")}
          </button>
          <button className="primary" disabled={busy}>
            {busy ? uiText("Wird importiert …") : uiText("Importieren")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
