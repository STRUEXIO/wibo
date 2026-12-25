import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useMemo, useState } from "react";
import type { Scene } from "./model";
import { saveBlob } from "./api";
import {
  contentExport,
  contentSnapshot,
  type ContentOptions,
} from "./content-export";

export function ContentExport({
  scene,
  selected,
  title,
  connected,
  onBack,
}: {
  scene: Scene;
  selected: string[];
  title: string;
  connected: boolean;
  onBack: () => void;
}) {
  const [captured, setCaptured] = useState(() => ({
    source: scene,
    snapshot: contentSnapshot(title, scene, selected),
  }));
  const [options, setOptions] = useState<ContentOptions>({
    scope: "board",
    kind: "all",
    order: "position",
    includeEmpty: false,
    format: "csv",
  });
  const [notice, setNotice] = useState("");
  const result = useMemo(() => {
    try {
      return { value: contentExport(captured.snapshot, options), error: "" };
    } catch (error) {
      return { value: undefined, error: (error as Error).message };
    }
  }, [captured, options]);
  const changed =
    captured.source !== scene ||
    captured.snapshot.title !== title ||
    JSON.stringify(captured.snapshot.selected) !== JSON.stringify(selected);
  function change(patch: Partial<ContentOptions>) {
    setOptions((current) => ({ ...current, ...patch }));
    setNotice("");
  }
  return (
    <div
      className="export-options content-export"
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <button onClick={onBack}>{uiText("Zurück zum Bildexport")}</button>
      <h3>{uiText("Texte und CSV")}</h3>
      <p>
        {uiText("Vollständige Objekttexte und Rahmenanleitungen aus dem lokal verfügbaren Boardstand. Auch noch nicht bestätigte Änderungen können enthalten sein. Bilder, Anhänge, Weblinks und Diskussionen werden nicht mit exportiert.")}
      </p>
      <label>
        {uiText("Exportumfang")}
        <select
          autoFocus
          value={options.scope}
          onChange={(e) =>
            change({ scope: e.target.value as ContentOptions["scope"] })
          }
        >
          <option value="board">{uiText("Gesamtes Board")}</option>
          <option
            value="selection"
            disabled={!captured.snapshot.selected.length}
          >
            {uiText("Auswahl beim Erfassen")}
          </option>
        </select>
      </label>
      <small>
        {uiText("Gruppen und Rahmeninhalte bleiben zusammen. Bis zu 2.000 Objekte im gewählten Bereich, vor dem Textfilter.")}
      </small>
      <label>
        {uiText("Objekte exportieren")}
        <select
          value={options.kind}
          onChange={(e) =>
            change({ kind: e.target.value as ContentOptions["kind"] })
          }
        >
          <option value="all">{uiText("Alle Objekttypen")}</option>
          <option value="notes">{uiText("Nur Haftnotizen")}</option>
        </select>
      </label>
      <label className="content-export-empty">
        <input
          type="checkbox"
          checked={options.includeEmpty}
          onChange={(e) => change({ includeEmpty: e.target.checked })}
        />
        {uiText("Objekte ohne Text einschließen")}
      </label>
      <label>
        {uiText("Reihenfolge")}
        <select
          value={options.order}
          onChange={(e) =>
            change({ order: e.target.value as ContentOptions["order"] })
          }
        >
          <option value="position">
            {uiText("Oben nach unten, dann links nach rechts")}
          </option>
          <option value="layer">{uiText("Ebenen: hinten nach vorne")}</option>
        </select>
      </label>
      <label>
        {uiText("Exportformat")}
        <select
          value={options.format}
          onChange={(e) =>
            change({ format: e.target.value as ContentOptions["format"] })
          }
        >
          <option value="csv">{uiText("CSV-Tabelle (.csv)")}</option>
          <option value="text">{uiText("Textdatei (.txt)")}</option>
        </select>
      </label>
      <small>
        {options.format === "csv"
          ? uiText("UTF-8 mit Semikolon. Formelähnliche Zellwerte erhalten ein führendes Apostroph als Textschutz. Eine Zeile je Objekt, mit Typ, Text, Anleitung, Farbe, Sperre und Kennung.")
          : uiText("UTF-8-Klartext mit einem Abschnitt je Objekt. Enthaltenes HTML oder Markdown wird nicht ausgeführt.")}
      </small>
      <p role="status">
        {uiText("Stand der Vorschau:")}{" "}
        {new Date(captured.snapshot.capturedAt).toLocaleString(uiLocale())}
        {result.value
          ? uiText(" · {0} von {1} Objekten", result.value.count, result.value.expandedCount)
          : ""}
      </p>
      {!connected && (
        <p role="status">
          {uiText("Offline: Es stehen nur die bereits lokal verfügbaren Inhalte zur Verfügung.")}
        </p>
      )}
      {changed && (
        <p role="status" className="library-conflict">
          {uiText("Board oder Auswahl haben sich geändert. Die Vorschau bleibt bis zur ausdrücklichen Aktualisierung unverändert.")}
        </p>
      )}
      <button
        onClick={() => {
          setCaptured({
            source: scene,
            snapshot: contentSnapshot(title, scene, selected),
          });
          setNotice("");
        }}
      >
        {uiText("Aktuellen Boardstand übernehmen")}
      </button>
      {result.error && (
        <p role="alert" className="error">
          {result.error}
        </p>
      )}
      {result.value && (
        <>
          <label>
            {uiText("Dateivorschau")}
            <textarea
              aria-label={uiText("Dateivorschau")}
              readOnly
              rows={9}
              value={result.value.text.slice(0, 12000)}
            />
          </label>
          {result.value.text.length > 12000 && (
            <small>
              {uiText("Vorschau auf 12.000 Zeichen begrenzt. Der Download enthält den vollständigen gewählten Umfang.")}
            </small>
          )}
          {!result.value.count && (
            <p>{uiText("Keine passenden Texte. Bitte Umfang oder Filter ändern.")}</p>
          )}
          <button
            className="primary"
            disabled={!result.value.count}
            onClick={() => {
              try {
                saveBlob(
                  new Blob([result.value!.text], { type: result.value!.mime }),
                  result.value!.name,
                );
                setNotice(uiText("Download gestartet: {0}", result.value!.name));
              } catch {
                setNotice(
                  uiText("Der Download konnte nicht gestartet werden. Bitte erneut versuchen."),
                );
              }
            }}
          >
            {options.format === "csv"
              ? uiText("CSV herunterladen")
              : uiText("Textdatei herunterladen")}
          </button>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
