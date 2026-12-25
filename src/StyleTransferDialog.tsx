import { uiText } from "../shared/i18n.mjs";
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
      `${sample.fill.color}${sample.fill.fillStyle === "none" ? uiText(" · transparente Formen") : sample.fill.fillStyle === "solid" ? uiText(" · gefüllte Formen") : uiText(" · Füllfarbe")}`,
    text:
      sample.text &&
      uiText("{0} Punkte · {1}{2} · {3} · {4} / {5}", sample.text.fontSize, sample.text.fontWeight === 700 ? uiText("Fett") : "Normal", sample.text.fontStyle === "italic" ? uiText(" · Kursiv") : "", sample.text.textColor, { left: uiText("Linksbündig"), center: uiText("Zentriert"), right: uiText("Rechtsbündig") }[sample.text.textAlign], { top: uiText("Oben"), middle: uiText("Mitte"), bottom: uiText("Unten") }[sample.text.verticalAlign]),
    contour:
      sample.contour &&
      uiText("{0} Punkte · {1} · {2}", sample.contour.strokeWidth, { solid: uiText("Durchgezogen"), dashed: uiText("Gestrichelt"), dotted: uiText("Gepunktet") }[sample.contour.strokeStyle], sample.contour.stroke),
    markers:
      sample.markers &&
      uiText("Start: {0} · Ende: {1}", markerLabel(sample.markers.startMarker), markerLabel(sample.markers.endMarker)),
  };
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Gestaltung übertragen")} busy={false} onClose={onClose}>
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
            {uiText("Wähle, welche Eigenschaften auf die aktuelle Auswahl übertragen werden. Die kopierte Gestaltung bleibt für weitere Auswahlen in diesem Tab verfügbar.")}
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
                      ? uiText("1 passendes Element")
                      : uiText("{0} passende Elemente", matches(section))}
                  </small>
                </span>
              </label>
            ))}
          </div>
          <p role="status">
            {uiText("Auswahl:")} {items.length}{uiText(". Davon betroffen:")} {affected.length}{uiText(". Inhalt, Position, Größe und Gruppen bleiben erhalten.")}
          </p>
          {sample.fill && (
            <small>
              {uiText("Transparenz gilt nur für geometrische Formen. Haftnotizen übernehmen die Füllfarbe; kopierte Haftnotizen ändern keine Formtransparenz.")}
            </small>
          )}
          {sample.text && (
            <small>
              {uiText("Textgestaltung umfasst auch die Ausrichtung. Die Texthöhe wird nicht automatisch angepasst.")}
            </small>
          )}
          {!!locked && (
            <p className="error" role="alert">
              {locked === 1
                ? uiText("Ein betroffenes Element ist gesperrt.")
                : uiText("{0} betroffene Elemente sind gesperrt.", locked)}{" "}
              {uiText("Bitte entsperren oder die Auswahl ändern.")}
            </p>
          )}
          {items.length > 200 && (
            <p className="error" role="alert">
              {uiText("Bitte höchstens 200 Elemente gleichzeitig gestalten.")}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="text-format-actions">
            <button type="button" onClick={onClose}>
              {uiText("Abbrechen")}
            </button>
            <button
              type="submit"
              className="primary"
              disabled={!affected.length || !!locked || items.length > 200}
            >
              {uiText("Übertragen")}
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
      auto: uiText("Automatisch"),
      none: uiText("Ohne"),
      arrow: uiText("Pfeil"),
      circle: uiText("Kreis"),
      diamond: uiText("Raute"),
    } as Record<string, string>
  )[value];
}
