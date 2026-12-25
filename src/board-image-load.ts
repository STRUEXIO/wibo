import { uiText } from "../shared/i18n.mjs";
import { requestWithDeadline } from "./save-status.ts";

/** Read-only image requests; explicit retries bypass a cached response. */
export function loadBoardImage(
  source: string,
  options: {
    token?: string;
    signal: AbortSignal;
    reload?: boolean;
    timeoutMs?: number;
  },
  fetcher: typeof fetch = fetch,
) {
  return requestWithDeadline(
    async (signal) => {
      const response = await fetcher(source, {
        method: "GET",
        credentials: "same-origin",
        headers: options.token ? { "X-Guest-Token": options.token } : {},
        cache: options.reload ? "reload" : "default",
        signal,
      });
      if (!response.ok) throw new Error(uiText("Bild nicht verfügbar."));
      return response.blob();
    },
    options.signal,
    options.timeoutMs ?? 20000,
  );
}
