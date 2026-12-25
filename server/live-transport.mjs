import { uiText } from "../shared/i18n.mjs";
// Queue watermark, not a message-size limit: one valid large update may exceed it.
export const LIVE_BUFFER_LIMIT = 1024 * 1024;
export const LIVE_CLOSE_GRACE_MS = 2000;

export function liveTransport({
  schedule = setTimeout,
  cancel = clearTimeout,
} = {}) {
  const closing = new Map();
  let stopped = false;
  function close(ws, code = 1011, reason = "") {
    if (stopped || ws.readyState === 3 || closing.has(ws)) return;
    const cleanup = () => {
      const entry = closing.get(ws);
      if (!entry) return;
      cancel(entry.timer);
      ws.off("close", cleanup);
      closing.delete(ws);
    };
    const timer = schedule(() => {
      cleanup();
      if (ws.readyState !== 3) ws.terminate();
    }, LIVE_CLOSE_GRACE_MS);
    timer.unref?.();
    closing.set(ws, { timer, cleanup });
    ws.once("close", cleanup);
    try {
      ws.close(code, reason);
    } catch {
      cleanup();
      ws.terminate();
    }
  }
  function send(ws, payload) {
    if (stopped || ws.readyState !== 1 || closing.has(ws)) return false;
    if (ws.bufferedAmount > LIVE_BUFFER_LIMIT) {
      close(ws, 1013, uiText("Live-Verbindung bitte neu aufbauen"));
      return false;
    }
    try {
      ws.send(payload, (error) => {
        if (error) close(ws);
      });
      return true;
    } catch {
      close(ws);
      return false;
    }
  }
  return {
    send,
    close,
    stop() {
      stopped = true;
      for (const { cleanup } of closing.values()) cleanup();
    },
  };
}
