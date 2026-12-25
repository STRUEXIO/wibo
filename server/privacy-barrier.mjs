import { uiText } from "../shared/i18n.mjs";
/**
 * A visibility change must not overtake an in-flight API response or scene
 * write. WiBo runs one app process (also required by its live room state).
 * Readers run concurrently; transitions have FIFO, exclusive access. This
 * covers secondary endpoints such as search and template creation as well.
 */
export function privacyBarrier() {
  let readers = 0,
    writer = false;
  const queue = [];
  function drain() {
    if (writer) return;
    while (queue.length) {
      const item = queue[0];
      if (item.cancelled) {
        queue.shift();
        continue;
      }
      if (item.exclusive && readers) return;
      queue.shift();
      if (item.exclusive) writer = true;
      else readers++;
      item.start(() => {
        if (item.exclusive) writer = false;
        else readers--;
        drain();
      });
      if (writer) return;
    }
  }
  return (req, res, next) => {
    let path;
    try {
      path = decodeURIComponent(req.path);
    } catch {
      return res.sendStatus(400);
    }
    const item = {
      exclusive:
        req.method === "POST" && /^\/boards\/[^/]+\/privacy\/?$/i.test(path),
    };
    let release, timeout;
    const done = () => {
      item.cancelled = true;
      const fn = release;
      release = null;
      clearTimeout(timeout);
      fn?.();
      if (!fn) drain();
    };
    res.once("finish", done);
    res.once("close", () => {
      // An aborted moderator request can still commit. Keep its barrier until
      // the handler ends its response, even if the socket has disappeared.
      if (!(item.exclusive && release)) done();
    });
    if (item.exclusive) {
      const end = res.end;
      res.end = function (...args) {
        try {
          return end.apply(this, args);
        } finally {
          done();
        }
      };
    }
    item.start = (fn) => {
      clearTimeout(timeout);
      release = fn;
      next();
    };
    // Do not hold up unrelated API traffic behind a slow, ongoing download.
    // The change fails without changing visibility; it can be retried later.
    if (item.exclusive) {
      timeout = setTimeout(() => {
        res.status(409).json({
          error:
            uiText("Noch laufende Anfragen. Bitte kurz warten und die Sichtbarkeit erneut ändern."),
        });
      }, 10000);
      timeout.unref?.();
    }
    queue.push(item);
    drain();
  };
}
