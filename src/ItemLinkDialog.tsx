import { uiText } from "../shared/i18n.mjs";
import { useState } from "react";
import { Dialog } from "./Dialog";
import type { Item } from "./model";
import { labels } from "./geometry";
import { normalizeItemLink, validItemLink } from "../shared/item-link.mjs";

export default function ItemLinkDialog({
  item,
  readOnly,
  onClose,
  onApply,
}: {
  item: Item;
  readOnly: boolean;
  onClose: () => void;
  onApply: (value: string) => void;
}) {
  const [value, setValue] = useState(item.link ?? ""),
    [error, setError] = useState("");
  let link: string | undefined,
    issue = "";
  try {
    link = normalizeItemLink(value);
  } catch (e) {
    issue = (e as Error).message;
  }
  const stored = validItemLink(item.link) ? item.link : undefined;
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog
        title={readOnly ? uiText("Link am Element") : uiText("Element verlinken")}
        busy={false}
        onClose={onClose}
      >
        <form
          className="item-link-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (readOnly || issue || link === item.link) return;
            try {
              onApply(value);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <p>
            {labels[item.type]}
            {item.text
              ? `: ${item.text.slice(0, 120)}${item.text.length > 120 ? "…" : ""}`
              : ""}
          </p>
          {stored && (
            <div className="item-link-destination">
              <strong>{new URL(stored).host}</strong>
              <span>{stored}</span>
              <a
                href={stored}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
              >
                {uiText("Gespeicherten Link öffnen ↗")}
              </a>
              <small>{uiText("Öffnet die Adresse in einem neuen Tab.")}</small>
            </div>
          )}
          {readOnly ? (
            <p>
              {uiText("Der Link kann mit deinem aktuellen Zugriff oder bei diesem Sperrmodus nicht geändert werden.")}
            </p>
          ) : (
            <>
              <label>
                {uiText("Webadresse")}
                <input
                  type="url"
                  maxLength={2048}
                  value={value}
                  placeholder="https://…"
                  onChange={(e) => {
                    setValue(e.target.value);
                    setError("");
                  }}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <small>
                {uiText("Vollständige HTTP-/HTTPS-Adresse. Der Link wird mit dem Board geteilt; Zugriffsrechte der Zielseite gelten weiterhin. Text und Position des Elements bleiben erhalten.")}
              </small>
              {stored && (
                <button
                  type="button"
                  onClick={() => {
                    setValue("");
                    setError("");
                  }}
                >
                  {uiText("Link entfernen")}
                </button>
              )}
              {!issue && value !== (item.link ?? "") && (
                <p className="item-link-change">
                  {link
                    ? uiText("Neues Ziel: {0}", link)
                    : uiText("Der Link wird beim Speichern entfernt.")}
                </p>
              )}
            </>
          )}
          {(issue || error) && (
            <p role="alert" className="error">
              {issue || error}
            </p>
          )}
          <div className="actions">
            <button type="button" onClick={onClose}>
              {readOnly ? uiText("Schließen") : uiText("Abbrechen")}
            </button>
            {!readOnly && (
              <button
                type="submit"
                className="primary"
                disabled={!!issue || link === item.link}
              >
                {uiText("Speichern")}
              </button>
            )}
          </div>
        </form>
      </Dialog>
    </div>
  );
}
