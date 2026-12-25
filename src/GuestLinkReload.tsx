import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api } from "./api";
import { requestWithDeadline } from "./save-status";
import type { GuestLink } from "./guest-library";

export function GuestLinkReload({
  boardId,
  inviteId,
  admin,
  disabled,
  onBusyChange,
  onLoaded,
  onUnavailable,
}: {
  boardId: string;
  inviteId: string;
  admin: boolean;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onLoaded: (invite: GuestLink, now: number) => void;
  onUnavailable: () => void;
}) {
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null),
    alive = useRef(true),
    pending = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);
  async function reload() {
    if (pending.current || disabled) return;
    pending.current = true;
    controller.current = new AbortController();
    onBusyChange(true);
    setError("");
    try {
      const result = await requestWithDeadline(
        (signal) =>
          api<{ invite: GuestLink; now: number }>(
            `${admin ? "/admin" : ""}/boards/${boardId}/invites/${inviteId}`,
            "GET",
            undefined,
            { signal },
          ),
        controller.current.signal,
      );
      if (alive.current) onLoaded(result.invite, result.now);
    } catch (reason) {
      if (alive.current) {
        setError((reason as Error).message);
        if ([401, 403, 404].includes((reason as { status: number }).status))
          onUnavailable();
      }
    } finally {
      pending.current = false;
      if (alive.current) onBusyChange(false);
    }
  }
  return (
    <div className="guest-link-reload">
      <p>
        {uiText("Dein Entwurf bleibt beim Laden erhalten. Prüfe ihn danach erneut gegen den aktuellen Stand.")}
      </p>
      <button type="button" disabled={disabled} onClick={() => void reload()}>
        <RefreshCw size={17} /> {uiText("Aktuellen Stand laden")}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
