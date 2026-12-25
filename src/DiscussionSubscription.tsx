import { uiText } from "../shared/i18n.mjs";
import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { api } from "./api";
export function DiscussionSubscription({
  boardId,
  threadId,
}: {
  boardId: string;
  threadId: string;
}) {
  const [enabled, setEnabled] = useState<boolean>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const path = `/account/discussions/${boardId}/${threadId}`;
  useEffect(() => {
    let alive = true;
    setEnabled(undefined);
    setError("");
    api<{ enabled: boolean }>(path)
      .then((r) => {
        if (alive) setEnabled(r.enabled);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [path]);
  async function toggle() {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ enabled: boolean }>(path, "PUT", {
        enabled: !enabled,
      });
      setEnabled(result.enabled);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="discussion-subscription">
      <button
        type="button"
        disabled={busy || enabled === undefined}
        aria-pressed={enabled}
        onClick={() => void toggle()}
      >
        {enabled ? <BellOff size={17} /> : <Bell size={17} />}{" "}
        {enabled ? uiText("Nicht mehr folgen") : uiText("Diskussion folgen")}
      </button>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
