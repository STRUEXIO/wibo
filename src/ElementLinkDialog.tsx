import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "./Dialog";
import { elementLink } from "./element-link";
import { guestToken } from "./api";
import { labels } from "./geometry";
import type { Item } from "./model";

export function ElementLinkDialog({
  boardId,
  item,
  available,
  onClose,
}: {
  boardId: string;
  item: Item;
  available: boolean;
  onClose: () => void;
}) {
  const [includeGuest, setIncludeGuest] = useState(false),
    [copied, setCopied] = useState(false),
    [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  let link = "",
    issue = "";
  try {
    link = elementLink(
      location.href,
      boardId,
      item.id,
      includeGuest ? guestToken : "",
    );
  } catch (failure) {
    issue = (failure as Error).message;
  }
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <Dialog title={uiText("Link zu diesem Element")} busy={busy} onClose={onClose}>
        <div className="element-link-content">
          <p>
            <strong>{labels[item.type]}</strong>
            {item.text ? `: ${item.text.slice(0, 160)}` : ""}
          </p>
          <p>
            {uiText("Der Link öffnet das Board und zeigt dieses Element. Position, Gruppierung und Sperren bleiben erhalten.")}
          </p>
          {guestToken && (
            <label className="element-link-guest">
              <input
                type="checkbox"
                checked={includeGuest}
                disabled={busy}
                onChange={(e) => {
                  setIncludeGuest(e.target.checked);
                  setCopied(false);
                  setError("");
                }}
              />
              {uiText("Vorhandenen Gastzugang in den Link übernehmen")}
            </label>
          )}
          <p>
            {includeGuest
              ? uiText("Dieser Link enthält deinen Gastzugang. Wer ihn erhält, kann das Board mit dessen bestehenden Rechten bis zum Ablauf oder Widerruf öffnen.")
              : uiText("Der Link enthält keinen Gastzugang und vergibt keine neuen Rechte. Empfänger benötigen Zugriff über ihr Teamkonto.")}
          </p>
          {!available && (
            <p role="alert" className="error">
              {uiText("Dieses Element wurde inzwischen entfernt. Bitte den Dialog schließen und ein anderes Ziel wählen.")}
            </p>
          )}
          {issue && (
            <p role="alert" className="error">
              {issue}
            </p>
          )}
          <label>
            {uiText("Elementlink")}
            <textarea
              ref={input}
              rows={4}
              readOnly
              value={available ? link : ""}
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          {error && <p role="status">{error}</p>}
          {copied && <p role="status">{uiText("Elementlink kopiert.")}</p>}
          <div className="actions">
            <button type="button" disabled={busy} onClick={onClose}>
              {uiText("Schließen")}
            </button>
            <button
              className="primary"
              type="button"
              disabled={busy || !available || !!issue}
              onClick={async () => {
                setBusy(true);
                setCopied(false);
                setError("");
                try {
                  await navigator.clipboard.writeText(link);
                  if (alive.current) setCopied(true);
                } catch {
                  if (alive.current) {
                    setError(
                      uiText("Automatisches Kopieren ist hier nicht verfügbar. Den markierten Link mit Strg/⌘+C oder dem Kopiermenü übernehmen."),
                    );
                    input.current?.focus();
                    input.current?.select();
                  }
                } finally {
                  if (alive.current) setBusy(false);
                }
              }}
            >
              {busy ? uiText("Wird kopiert …") : uiText("Link kopieren")}
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
