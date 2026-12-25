import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { Dialog } from "./Dialog";
import qrcode from "qrcode-generator";
import { api } from "./api";
import { viewerLink } from "./presentation-stage";

/** QR code as plain SVG rectangles (no HTML injection). */
export function QrSvg({ text, label }: { text: string; label: string }) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(),
    margin = 4,
    size = n + margin * 2;
  let path = "";
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (qr.isDark(r, c)) path += `M${c + margin} ${r + margin}h1v1h-1z`;
  return (
    <svg
      className="qr-code"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
}

export type GuestViewerLink = { url: string; expires: number };

/**
 * Invite an audience: board link for members, optional view-only guest link.
 * Turns on sharing so that joining devices follow immediately.
 */
export function ViewerInvite({
  boardId,
  canShare,
  sharing,
  onShare,
  canCreateGuestLink,
  guestLink,
  onGuestLink,
  onShowOnStage,
  showingOnStage,
  onClose,
}: {
  boardId: string;
  canShare: boolean;
  sharing: boolean;
  onShare: (value: boolean) => void;
  canCreateGuestLink: boolean;
  guestLink?: GuestViewerLink;
  onGuestLink: (link: GuestViewerLink) => void;
  onShowOnStage: (url: string | null) => void;
  showingOnStage: boolean;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [copied, setCopied] = useState(""),
    [mode, setMode] = useState<"team" | "guest">(guestLink ? "guest" : "team");
  useEffect(() => {
    if (canShare && !sharing) onShare(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const teamUrl = viewerLink(location.origin, boardId),
    url = mode === "guest" ? guestLink?.url : teamUrl;
  async function createGuest() {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ token: string; expires: number }>(
        `/boards/${encodeURIComponent(boardId)}/invites`,
        "POST",
        {
          label: uiText("Präsentation {0}", new Date().toLocaleDateString(uiLocale())),
          role: "viewer",
          hours: 24,
        },
      );
      onGuestLink({
        url: viewerLink(location.origin, boardId, result.token),
        expires: result.expires,
      });
      setMode("guest");
    } catch (e) {
      setError(
        (e as Error).message || uiText("Der Gastlink konnte nicht erstellt werden."),
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
    } catch {
      setError(
        uiText("Kopieren ist hier nicht erlaubt. Bitte den Link markieren und kopieren."),
      );
    }
  }
  return (
    <div className="viewer-invite" onKeyDown={(e) => e.stopPropagation()}>
      <Dialog title={uiText("Zuschauer einladen")} busy={busy} onClose={onClose}>
        {!canShare ? (
          <p role="status">
            {uiText("Nur Bearbeiter und Besitzer können ihre Präsentation teilen. Bitte eine dieser Personen, zu präsentieren.")}
          </p>
        ) : (
          <>
            <div
              className="viewer-invite-modes"
              role="radiogroup"
              aria-label={uiText("Für wen")}
            >
              <button
                role="radio"
                aria-checked={mode === "team"}
                onClick={() => setMode("team")}
              >
                {uiText("Teammitglieder")}
              </button>
              <button
                role="radio"
                aria-checked={mode === "guest"}
                disabled={!guestLink && !canCreateGuestLink}
                title={
                  !guestLink && !canCreateGuestLink
                    ? uiText("Gastlinks können nur Team-Besitzer erstellen.")
                    : undefined
                }
                onClick={() => setMode("guest")}
              >
                {uiText("Gäste ohne Konto")}
              </button>
            </div>
            {url ? (
              <>
                <QrSvg
                  text={url}
                  label={uiText("QR-Code zum Mitverfolgen der Präsentation")}
                />
                <p className="viewer-invite-hint">
                  {mode === "team"
                    ? uiText("Scannen, anmelden – das Gerät folgt deiner Präsentation automatisch.")
                    : uiText("Nur ansehen, ohne Konto. Gültig bis {0}; in den Gastfreigaben widerrufbar.", new Date(guestLink!.expires).toLocaleString(uiLocale(), { dateStyle: "short", timeStyle: "short" }))}
                </p>
                <div className="viewer-invite-link">
                  <input
                    readOnly
                    value={url}
                    aria-label={uiText("Link zum Mitverfolgen")}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <button onClick={() => void copy(url)}>
                    <Copy size={16} /> {copied === url ? uiText("Kopiert") : uiText("Kopieren")}
                  </button>
                </div>
                <label className="viewer-invite-stage">
                  <input
                    type="checkbox"
                    checked={showingOnStage}
                    onChange={(e) =>
                      onShowOnStage(e.target.checked ? url : null)
                    }
                  />
                  {uiText("Groß auf der Leinwand zeigen")}
                </label>
              </>
            ) : (
              <div className="viewer-invite-guest">
                <p>
                  {uiText("Erstellt einen Gastlink „nur ansehen“, 24 Stunden gültig. Er gilt nur für dieses Board.")}
                </p>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => void createGuest()}
                >
                  {busy ? uiText("Wird erstellt …") : uiText("Gastlink erstellen")}
                </button>
              </div>
            )}
            {!sharing && (
              <p className="presentation-error" role="alert">
                {uiText("Die Präsentation wird gerade nicht geteilt. Ohne Verbindung können Zuschauer nicht folgen.")}
              </p>
            )}
          </>
        )}
        {error && (
          <p className="presentation-error" role="alert">
            {error}
          </p>
        )}
      </Dialog>
    </div>
  );
}
