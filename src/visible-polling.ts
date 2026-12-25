type PollEnvironment = {
  visible: () => boolean;
  subscribe: (listener: () => void) => () => void;
  schedule: (
    callback: () => void,
    delay: number,
  ) => ReturnType<typeof setTimeout>;
  cancel: (timer: ReturnType<typeof setTimeout>) => void;
};

/** Initial load always runs; periodic reads pause in hidden tabs and never overlap. */
export function visiblePolling(
  refresh: () => Promise<unknown>,
  interval = 30000,
  environment?: PollEnvironment,
) {
  const env = environment ?? {
    visible: () => !document.hidden,
    subscribe: (listener: () => void) => {
      document.addEventListener("visibilitychange", listener);
      return () => document.removeEventListener("visibilitychange", listener);
    },
    schedule: (callback: () => void, delay: number) =>
      setTimeout(callback, delay),
    cancel: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
  };
  let stopped = false,
    running = false,
    again = false;
  let visible = env.visible();
  let timer: ReturnType<typeof setTimeout> | undefined;
  function cancel() {
    if (timer !== undefined) env.cancel(timer);
    timer = undefined;
  }
  async function run(initial = false) {
    cancel();
    if (stopped || (!initial && !env.visible())) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      await refresh();
    } catch {
      /* The caller owns its visible error; a failed read must not stop later polls. */
    } finally {
      running = false;
      if (!stopped && env.visible()) {
        if (again) {
          again = false;
          void run();
        } else timer = env.schedule(() => void run(), interval);
      } else again = false;
    }
  }
  const unsubscribe = env.subscribe(() => {
    const next = env.visible();
    if (next === visible) return;
    visible = next;
    cancel();
    if (visible) void run();
    else again = false;
  });
  void run(true);
  return () => {
    stopped = true;
    again = false;
    cancel();
    unsubscribe();
  };
}
