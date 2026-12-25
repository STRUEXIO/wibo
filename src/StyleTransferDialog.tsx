import { useState } from "react";
import { Dialog } from "./Dialog";
import { editable } from "./editor";
import type { Item } from "./model";
import {
  styleSections,
  styleSectionLabels,
  stylePatchFor,
  type StyleSample,
  type StyleSection,
} from "./style-transfer";

export default function StyleTransferDialog({
  items,
  sample,
  onClose,
  onApply,
}: {
  items: Item[];
  sample: StyleSample;
  onClose: () => void;
  onApply: (sections: StyleSection[]) => void;
}) {
  const available = styleSections.filter((section) => sample[section]);
  const matches = (section: StyleSection) =>
    items.filter(
      (item) => Object.keys(stylePatchFor(sample, item, [section])).length,
    ).length;
  const [sections, setSections] = useState<StyleSection[]>(
      available.filter((section) => matches(section)),
    ),
    [error, setError] = useState("");
  const affected = items.filter(
    (item) => Object.keys(stylePatchFor(sample, item, sections)).length,
  );
  const locked = affected.filter((item) => !editable(item)).length;
  const summaries: Partial<Record<StyleSection, string>> = {
    fill:
      sample.fill &&
      `${sample.fill.color}${sample.fill.fillStyle === "none" ? " · transparente Formen" : sample.fill.fillStyle === "solid" ? " · gefüllte Formen" : " · Füllfarbe"}`,
    text:
      sample.text &&
      `${sample.text.fontSize} Punkte · ${sample.text.fontWeight === 700 ? "Fett" : "Normal"}${sample.text.fontStyle === "italic" ? " · Kursiv" : ""} · ${sample.text.textColor} · ${{ left: "Linksbündig", center: "Zentriert", right: "Rechtsbündig" }[sample.text.textAlign]} / ${{ top: "Oben", middle: "Mitte", bottom: "Unten" }[sample.text.verticalAlign]}`,
    contour:
      sample.contour &&
      `${sample.contour.strokeWidth} Punkte · ${{ solid: "Durchgezogen", dashed: "Gestrichelt", dotted: "Gepunktet" }[sample.contour.strokeStyle]} · ${sample.contour.stroke}`,
    markers:
      sample.markers &&
      `Start: ${markerLabel(sample.markers.startMarker)} · Ende: ${markerLabel(sample.markers.endMarker)}`,
  };
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title="Gestaltung übertragen" busy={false} onClose={onClose}>
        <form
          className="text-format-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!affected.length || locked || items.length > 200) return;
            try {
              onApply(sections);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <p>
            Wähle, welche Eigenschaften auf die aktuelle Auswahl übertragen
            werden. Die kopierte Gestaltung bleibt für weitere Auswahlen in
            diesem Tab verfügbar.
          </p>
          <div className="style-transfer-sections">
            {available.map((section) => (
              <label key={section} className="style-transfer-option">
                <input
                  type="checkbox"
                  aria-label={styleSectionLabels[section]}
                  checked={sections.includes(section)}
                  disabled={!matches(section)}
                  onChange={(e) => {
                    setSections((previous) =>
                      e.target.checked
                        ? [...previous, section]
                        : previous.filter((entry) => entry !== section),
                    );
                    setError("");
                  }}
                />
                <span>
                  <strong>{styleSectionLabels[section]}</strong>
                  <small>{summaries[section]}</small>
                  <small>
                    {matches(section) === 1
                      ? "1 passendes Element"
                      : `${matches(section)} passende Elemente`}
                  </small>
                </span>
              </label>
            ))}
          </div>
          <p role="status">
            Auswahl: {items.length}. Davon betroffen: {affected.length}. Inhalt,
            Position, Größe und Gruppen bleiben erhalten.
          </p>
          {sample.fill && (
            <small>
              Transparenz gilt nur für geometrische Formen. Haftnotizen
              übernehmen die Füllfarbe; kopierte Haftnotizen ändern keine
              Formtransparenz.
            </small>
          )}
          {sample.text && (
            <small>
              Textgestaltung umfasst auch die Ausrichtung. Die Texthöhe wird
              nicht automatisch angepasst.
            </small>
          )}
          {!!locked && (
            <p className="error" role="alert">
              {locked === 1
                ? "Ein betroffenes Element ist gesperrt."
                : `${locked} betroffene Elemente sind gesperrt.`}{" "}
              Bitte entsperren oder die Auswahl ändern.
            </p>
          )}
          {items.length > 200 && (
            <p className="error" role="alert">
              Bitte höchstens 200 Elemente gleichzeitig gestalten.
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="text-format-actions">
            <button type="button" onClick={onClose}>
              Abbrechen
            </button>
            <button
              type="submit"
              className="primary"
              disabled={!affected.length || !!locked || items.length > 200}
            >
              Übertragen
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
function markerLabel(value: string) {
  return (
    {
      auto: "Automatisch",
      none: "Ohne",
      arrow: "Pfeil",
      circle: "Kreis",
      diamond: "Raute",
    } as Record<string, string>
  )[value];
}
