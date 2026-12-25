import { loadBoardImage } from "./board-image-load.ts";
import { boardImageRequests } from "./board-image-requests.ts";

type Runtime = {
  load: typeof loadBoardImage;
  createUrl: (blob: Blob) => string;
  revokeUrl: (url: string) => void;
};
type Entry = {
  generation: number;
  references: number;
  failed: boolean;
  controller: AbortController;
  url?: string;
  result: Promise<string>;
};
export type BoardImageLease = {
  generation: number;
  result: Promise<string>;
  invalidate: () => void;
  release: () => void;
};

/** Share only while in use; there is no idle cache across closed board views. */
export class BoardImagePool {
  private entries = new Map<string, Entry>();
  private generation = 0;
  private runtime: Runtime;
  constructor(
    runtime: Runtime = {
      load: (source, options) => boardImageRequests.load(source, options),
      createUrl: (blob) => URL.createObjectURL(blob),
      revokeUrl: (url) => URL.revokeObjectURL(url),
    },
  ) {
    this.runtime = runtime;
  }

  acquire(
    source: string,
    options: { token?: string; refreshFrom?: number } = {},
  ): BoardImageLease {
    const key = JSON.stringify([source, options.token || ""]);
    let entry = this.entries.get(key);
    // A second retry may join a newer successful/in-flight request, but never a known failed one.
    if (
      !entry ||
      (options.refreshFrom !== undefined &&
        (entry.generation === options.refreshFrom || entry.failed))
    ) {
      const created: Entry = {
        generation: ++this.generation,
        references: 0,
        failed: false,
        controller: new AbortController(),
        result: undefined as unknown as Promise<string>,
      };
      created.result = Promise.resolve()
        .then(async () => {
          created.controller.signal.throwIfAborted();
          const blob = await this.runtime.load(source, {
            token: options.token,
            signal: created.controller.signal,
            reload: options.refreshFrom !== undefined,
          });
          created.controller.signal.throwIfAborted();
          created.url = this.runtime.createUrl(blob);
          return created.url;
        })
        .catch((error) => {
          created.failed = true;
          throw error;
        });
      this.entries.set(key, created);
      entry = created;
    }
    const owned = entry;
    owned.references++;
    let released = false;
    return {
      generation: owned.generation,
      result: owned.result,
      invalidate: () => {
        if (!released) owned.failed = true;
      },
      release: () => {
        if (released) return;
        released = true;
        if (--owned.references > 0) return;
        owned.controller.abort();
        if (owned.url) this.runtime.revokeUrl(owned.url);
        // Older leases can outlive a replacement; they must not evict its entry.
        if (this.entries.get(key) === owned) this.entries.delete(key);
      },
    };
  }
}

export const boardImages = new BoardImagePool();
