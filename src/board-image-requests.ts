import { loadBoardImage } from "./board-image-load.ts";

export const MAX_BOARD_IMAGE_REQUESTS = 4;
type Options = Parameters<typeof loadBoardImage>[1];
type WaitingRequest = { start: () => void };

/** Bound transfers (including response bodies), not the browser's later image decoding. */
export class BoardImageRequests {
  private active = 0;
  private waiting = new Set<WaitingRequest>();

  load(source: string, options: Options, fetcher: typeof fetch = fetch) {
    return new Promise<Blob>((resolve, reject) => {
      if (options.signal.aborted) {
        reject(options.signal.reason);
        return;
      }
      const cancel = () => {
        this.waiting.delete(request);
        reject(options.signal.reason);
      };
      const request: WaitingRequest = {
        start: () => {
          options.signal.removeEventListener("abort", cancel);
          this.active++;
          // Start the deadline only when this request actually gets a transfer slot.
          void loadBoardImage(source, options, fetcher)
            .then(resolve, reject)
            .finally(() => {
              this.active--;
              this.drain();
            });
        },
      };
      options.signal.addEventListener("abort", cancel, { once: true });
      this.waiting.add(request);
      this.drain();
    });
  }

  private drain() {
    while (this.active < MAX_BOARD_IMAGE_REQUESTS && this.waiting.size) {
      const request = this.waiting.values().next().value!;
      this.waiting.delete(request);
      request.start();
    }
  }
}

export const boardImageRequests = new BoardImageRequests();
