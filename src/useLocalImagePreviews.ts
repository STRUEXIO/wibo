import { useEffect, useState } from "react";
import { imagePreviewQueue } from "./image-preview-queue";
import { localImagePreview } from "./local-image-preview";

/** File identity distinguishes equal names; selection changes never restart decoding. */
export function useLocalImagePreviews(files: File[], enabled: boolean) {
  const [state, setState] = useState<{
    files: File[];
    urls: Map<File, string | null>;
  }>({ files, urls: new Map() });
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController(),
      urls: string[] = [];
    setState({ files, urls: new Map() });
    void imagePreviewQueue(files, {
      signal: controller.signal,
      // Local dimensions are unknown until decoding; release one original before starting another.
      concurrency: 1,
      load: (file, signal) => localImagePreview(file, signal),
      result: (file, blob) => {
        const url = blob ? URL.createObjectURL(blob) : null;
        if (url) urls.push(url);
        setState((previous) => ({
          files,
          urls: new Map(previous.urls).set(file, url),
        }));
      },
    });
    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [files, enabled]);
  return enabled && state.files === files
    ? state.urls
    : new Map<File, string | null>();
}
