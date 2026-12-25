import { uiText } from "../shared/i18n.mjs";
export const guestToken =
  new URLSearchParams(location.hash.slice(1)).get("guest") || "";
export async function api<T = any>(
  path: string,
  method = "GET",
  body?: unknown,
  options?: { signal?: AbortSignal },
): Promise<T> {
  const response = await fetch("/api" + path, {
    method,
    headers: {
      "Accept-Language": document.documentElement.lang,
      "Content-Type": "application/json",
      ...(guestToken ? { "X-Guest-Token": guestToken } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: options?.signal,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({
      error: uiText("Anfrage fehlgeschlagen (") + response.status + ").",
    }));
    throw Object.assign(new Error(error.error), {
      status: response.status,
      conflictId: error.conflictId,
    });
  }
  return response.json();
}
export async function download(path: string, name: string) {
  saveBlob(await loadBlob(path), name);
}
export async function loadBlob(path: string, signal?: AbortSignal) {
  const res = await fetch("/api" + path, {
    headers: { "Accept-Language": document.documentElement.lang, ...(guestToken ? { "X-Guest-Token": guestToken } : {}) },
    signal,
  });
  if (!res.ok) throw new Error(uiText("Download nicht möglich."));
  return res.blob();
}
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
