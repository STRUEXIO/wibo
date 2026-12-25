import { uiText } from "../shared/i18n.mjs";
import { protectedBoard } from "./privacy.mjs";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { lookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { z } from "zod";
import { recordAudit } from "./audit.mjs";
import { secretBox } from "./settings.mjs";

export const webhookEvents = {
  get "board.created"() { return uiText("Board angelegt"); },
  get "board.updated"() { return uiText("Boardinhalt geändert (höchstens einmal pro Minute)"); },
  get "board.renamed"() { return uiText("Board umbenannt"); },
  get "comment.created"() { return uiText("Kommentar geschrieben"); },
  get "file.uploaded"() { return uiText("Datei hochgeladen"); },
};
const RETRIES = [60e3, 5 * 60e3, 30 * 60e3, 2 * 3600e3, 6 * 3600e3];

function privateV4([a, b, c]) {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}
/** Parses any valid IPv6 notation into its 16 bytes (undefined if invalid). */
export function ipv6Bytes(address) {
  let text = address.replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (isIP(text) !== 6) return undefined;
  const words = [];
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (tail) {
    const v4 = tail[1].split(".").map(Number);
    text =
      text.slice(0, -tail[1].length) +
      ((v4[0] << 8) | v4[1]).toString(16) +
      ":" +
      ((v4[2] << 8) | v4[3]).toString(16);
  }
  const [head, rest] = text.split("::");
  const part = (s) => (s ? s.split(":").map((w) => parseInt(w, 16)) : []);
  const left = part(head),
    right = rest === undefined ? [] : part(rest);
  const fill = 8 - left.length - right.length;
  if (fill < 0 || (rest === undefined && fill !== 0)) return undefined;
  words.push(...left, ...Array(fill).fill(0), ...right);
  return words.flatMap((w) => [w >> 8, w & 255]);
}
/** Addresses webhooks must not reach (internal networks, metadata). */
export function privateAddress(address) {
  const plain = String(address).replace(/^\[|\]$/g, "");
  if (isIP(plain) === 4) return privateV4(plain.split(".").map(Number));
  const b = ipv6Bytes(plain);
  if (!b) return true; // unknown notation: refuse
  const zero = (from, to) => b.slice(from, to).every((x) => x === 0);
  const v4 = (at) => privateV4(b.slice(at, at + 4));
  // ::/96 (unspecified, loopback, IPv4-compatible), ::ffff:0:0/96 mapped,
  // ::ffff:0:0:0/96 translated: judge the embedded IPv4 address.
  if (zero(0, 12)) return v4(12);
  if (zero(0, 10) && b[10] === 255 && b[11] === 255) return v4(12);
  if (zero(0, 8) && b[8] === 255 && b[9] === 255 && zero(10, 12)) return v4(12);
  // NAT64 well-known prefix embeds IPv4; its local-use /48 is internal.
  if (b[0] === 0 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) {
    if (zero(4, 12)) return v4(12);
    return b[4] === 0 && b[5] === 1;
  }
  // 6to4 embeds IPv4 in bytes 2-5.
  if (b[0] === 0x20 && b[1] === 0x02) return v4(2);
  // Teredo (2001::/32) tunnels to hidden IPv4 targets; documentation range.
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0 && b[3] === 0) return true;
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8)
    return true;
  // Discard prefix 100::/64.
  if (b[0] === 1 && b[1] === 0 && zero(2, 8)) return true;
  return (
    (b[0] & 0xfe) === 0xfc || // unique local fc00::/7
    (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) || // link-local fe80::/10
    (b[0] === 0xfe && (b[1] & 0xc0) === 0xc0) || // site-local fec0::/10
    b[0] === 0xff // multicast
  );
}

export function signature(secret, body) {
  return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
}

/**
 * Posts a payload. The DNS lookup itself refuses private addresses, so a
 * name cannot be switched to an internal address between check and connect.
 */
export function deliver(url, body, headers, { allowPrivate = false } = {}) {
  return new Promise((resolve) => {
    let target;
    try {
      target = new URL(url);
    } catch {
      return resolve({ ok: false, error: uiText("Ungültige Adresse") });
    }
    const client = target.protocol === "https:" ? https : http;
    const guard = (host, options, callback) =>
      lookup(host, { ...options, all: true }, (error, addresses) => {
        if (error) return callback(error);
        const list = Array.isArray(addresses) ? addresses : [addresses];
        if (!allowPrivate && list.some((a) => privateAddress(a.address)))
          return callback(
            Object.assign(new Error(uiText("Interne Adresse nicht erlaubt")), {
              code: "EPRIVATE",
            }),
          );
        if (options.all) callback(null, list);
        else callback(null, list[0].address, list[0].family);
      });
    const literal = target.hostname.replace(/^\[|\]$/g, "");
    if (!allowPrivate && isIP(literal) && privateAddress(literal))
      return resolve({ ok: false, error: uiText("Interne Adresse nicht erlaubt") });
    const request = client.request(
      target,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": "WiBo-Webhook/1",
          "content-length": Buffer.byteLength(body),
          ...headers,
        },
        lookup: guard,
        timeout: 10000,
      },
      (response) => {
        response.resume();
        response.on("end", () =>
          resolve({
            ok: response.statusCode >= 200 && response.statusCode < 300,
            status: response.statusCode,
          }),
        );
      },
    );
    request.on("timeout", () =>
      request.destroy(new Error(uiText("Zeitüberschreitung"))),
    );
    request.on("error", (error) =>
      resolve({ ok: false, error: error.message.slice(0, 200) }),
    );
    request.end(body);
  });
}

/** Event fan-out to the team's webhooks plus the delivery worker. */
export function createWebhooks(
  db,
  {
    setupKey,
    origin,
    allowPrivate = false,
    send = deliver,
    now = Date.now,
    autoStart = true,
    updateDelay = 60000,
  } = {},
) {
  const box = secretBox(setupKey || "wibo", "webhook");
  const throttled = new Map();
  let timer,
    running = false;
  async function protectedSource(data) {
    if (!data?.board?.id) return false;
    return protectedBoard(
      (
        await db.query("SELECT privacy FROM boards WHERE id=$1", [
          data.board.id,
        ])
      ).rows[0],
    );
  }
  async function enqueue(teamId, event, data) {
    if (await protectedSource(data)) return;
    const hooks = (
      await db.query(
        "SELECT w.id, w.events, t.name AS team_name FROM webhooks w JOIN teams t ON t.id=w.team_id WHERE w.team_id=$1 AND w.active=true",
        [teamId],
      )
    ).rows.filter((hook) => hook.events.includes(event));
    for (const hook of hooks) {
      const id = randomUUID(),
        at = now();
      const payload = {
        id,
        event,
        createdAt: new Date(at).toISOString(),
        team: { id: teamId, name: hook.team_name },
        data,
      };
      await db.query(
        "INSERT INTO webhook_deliveries (id,webhook_id,event,payload,status,attempts,next_attempt,created) VALUES ($1,$2,$3,$4,'pending',0,$5,$5)",
        [id, hook.id, event, JSON.stringify(payload), at],
      );
    }
    if (hooks.length) schedule(50);
  }
  const boardData = (board) => ({
    board: {
      id: board.id,
      title: board.title,
      url: `${origin}/?board=${encodeURIComponent(board.id)}`,
    },
  });
  /** Fire-and-forget: webhook problems never break the request. */
  function emit(teamId, event, data) {
    if (!teamId) return;
    enqueue(teamId, event, data).catch((error) =>
      console.error("Webhook enqueue failed", error.message),
    );
  }
  function board(event, row, extra = {}) {
    if (!row) return;
    emit(row.team_id, event, { ...boardData(row), ...extra });
  }
  /** At most one update per board and minute, sent after the burst. */
  function boardUpdated(id) {
    if (throttled.has(id)) return;
    throttled.set(id, true);
    const fire = setTimeout(async () => {
      throttled.delete(id);
      try {
        const row = (
          await db.query("SELECT id,team_id,title FROM boards WHERE id=$1", [
            id,
          ])
        ).rows[0];
        if (row) emit(row.team_id, "board.updated", boardData(row));
      } catch (error) {
        console.error(uiText("Webhook update failed"), error.message);
      }
    }, updateDelay);
    fire.unref?.();
  }
  async function attempt(row) {
    if (await protectedSource(row.payload?.data)) {
      await db.query(
        "UPDATE webhook_deliveries SET status='failed',payload=$1,next_attempt=NULL,error=$2,finished=$3 WHERE id=$4",
        ["{}", uiText("Board ist geschützt"), now(), row.id],
      );
      return { ok: false, error: uiText("Board ist geschützt") };
    }
    const body = JSON.stringify(row.payload);
    let secret = "";
    try {
      secret = box.open(row.secret);
    } catch {
      /* unreadable secret (setup key changed): still deliver, unsigned */
    }
    const result = await send(
      row.url,
      body,
      {
        "x-wibo-event": row.event,
        "x-wibo-delivery": row.id,
        ...(secret ? { "x-wibo-signature": signature(secret, body) } : {}),
      },
      { allowPrivate },
    );
    const at = now();
    const attempts = row.attempts + 1;
    const final = result.ok || attempts > RETRIES.length;
    await db.query(
      "UPDATE webhook_deliveries SET status=$1, attempts=$2, next_attempt=$3, response_code=$4, error=$5, finished=$6 WHERE id=$7",
      [
        result.ok ? "delivered" : final ? "failed" : "pending",
        attempts,
        final ? null : at + RETRIES[attempts - 1],
        result.status ?? null,
        result.ok ? null : (result.error ?? `HTTP ${result.status}`),
        final ? at : null,
        row.id,
      ],
    );
    await db.query(
      "UPDATE webhooks SET last_status=$1, last_delivery=$2, failures=CASE WHEN $3 THEN 0 ELSE failures+1 END WHERE id=$4",
      [
        result.ok
          ? `HTTP ${result.status}`
          : (result.error ?? `HTTP ${result.status}`),
        at,
        result.ok,
        row.webhook_id,
      ],
    );
    return result;
  }
  async function run() {
    if (running) return;
    running = true;
    try {
      const due = (
        await db.query(
          "SELECT d.*, w.url, w.secret FROM webhook_deliveries d JOIN webhooks w ON w.id=d.webhook_id WHERE d.status='pending' AND d.next_attempt<=$1 AND w.active=true ORDER BY d.next_attempt LIMIT 20",
          [now()],
        )
      ).rows;
      for (const row of due) await attempt(row);
      await db.query("DELETE FROM webhook_deliveries WHERE created < $1", [
        now() - 14 * 86400000,
      ]);
      if (due.length === 20) schedule(100);
    } catch (error) {
      console.error("Webhook delivery failed", error.message);
    } finally {
      running = false;
    }
  }
  function schedule(delay = 15000) {
    if (!autoStart) return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      await run();
      schedule();
    }, delay);
    timer.unref?.();
  }
  schedule();
  return {
    emit,
    board,
    boardUpdated,
    run,
    attempt,
    seal: (value) => box.seal(value),
    stop: () => clearTimeout(timer),
  };
}

const hookInput = z
  .object({
    url: z.string().trim().url().max(2000),
    events: z
      .array(z.enum(Object.keys(webhookEvents)))
      .min(1)
      .max(Object.keys(webhookEvents).length),
    active: z.boolean().default(true),
  })
  .strict();

export function registerWebhooks(
  app,
  { db, needUser, teamRole, webhooks, allowPrivate = false },
) {
  const owner = async (req, res, next) => {
    if ((await teamRole(req, req.params.id)) !== "owner")
      return res.status(403).json({
        error: uiText("Nur Besitzerinnen und Besitzer des Teams verwalten Webhooks."),
      });
    res.setHeader("Cache-Control", "no-store");
    next();
  };
  const view = (w) => ({
    id: w.id,
    url: w.url,
    events: w.events,
    active: w.active,
    created: Number(w.created),
    createdBy: w.created_by,
    failures: w.failures,
    lastStatus: w.last_status,
    lastDelivery: w.last_delivery ? Number(w.last_delivery) : null,
  });
  const checkUrl = (url) => {
    const target = new URL(url);
    if (!["https:", "http:"].includes(target.protocol))
      return uiText("Nur http- und https-Adressen.");
    if (target.protocol === "http:" && !allowPrivate)
      return uiText("Bitte eine https-Adresse verwenden.");
    if (target.username || target.password)
      return uiText("Zugangsdaten gehören nicht in die Adresse; zur Prüfung dient die Signatur.");
    return "";
  };
  app.get("/api/teams/:id/webhooks", needUser, owner, async (req, res) => {
    const hooks = (
      await db.query(
        "SELECT * FROM webhooks WHERE team_id=$1 ORDER BY created",
        [req.params.id],
      )
    ).rows;
    const recent = (
      await db.query(
        "SELECT d.id,d.webhook_id,d.event,d.status,d.attempts,d.response_code,d.error,d.created FROM webhook_deliveries d JOIN webhooks w ON w.id=d.webhook_id WHERE w.team_id=$1 ORDER BY d.created DESC LIMIT 50",
        [req.params.id],
      )
    ).rows;
    res.json({
      events: webhookEvents,
      webhooks: hooks.map((w) => ({
        ...view(w),
        deliveries: recent
          .filter((d) => d.webhook_id === w.id)
          .slice(0, 10)
          .map((d) => ({
            id: d.id,
            event: d.event,
            status: d.status,
            attempts: d.attempts,
            responseCode: d.response_code,
            error: d.error,
            created: Number(d.created),
          })),
      })),
    });
  });
  async function audit(c, req, action, hook, fields) {
    await recordAudit(c, {
      action,
      actor: req.user,
      target: { id: hook.id, name: new URL(hook.url).host.slice(0, 120) },
      fields,
    });
  }
  app.post("/api/teams/:id/webhooks", needUser, owner, async (req, res) => {
    const parsed = hookInput.safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({
        error: uiText("Bitte eine gültige Adresse und mindestens ein Ereignis wählen."),
      });
    const problem = checkUrl(parsed.data.url);
    if (problem) return res.status(422).json({ error: problem });
    const count = (
      await db.query(
        "SELECT count(*)::int AS n FROM webhooks WHERE team_id=$1",
        [req.params.id],
      )
    ).rows[0].n;
    if (count >= 10)
      return res.status(422).json({ error: uiText("Höchstens 10 Webhooks pro Team.") });
    const secret = "whsec_" + randomBytes(24).toString("base64url");
    const hook = {
      id: randomUUID(),
      team_id: req.params.id,
      url: parsed.data.url,
      events: parsed.data.events,
      active: parsed.data.active,
      created: Date.now(),
      created_by: req.user.name,
      failures: 0,
    };
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query(
        "INSERT INTO webhooks (id,team_id,url,secret,events,active,created,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          hook.id,
          hook.team_id,
          hook.url,
          webhooks.seal(secret),
          JSON.stringify(hook.events),
          hook.active,
          hook.created,
          hook.created_by,
        ],
      );
      await audit(c, req, "webhook.created", hook, [
        "webhookUrl",
        "webhookEvents",
      ]);
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
    res.status(201).json({ ...view(hook), secret });
  });
  app.patch(
    "/api/teams/:id/webhooks/:hook",
    needUser,
    owner,
    async (req, res) => {
      const parsed = z
        .object({
          url: z.string().trim().url().max(2000).optional(),
          events: hookInput.shape.events.optional(),
          active: z.boolean().optional(),
          rotateSecret: z.literal(true).optional(),
        })
        .strict()
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: uiText("Eingaben prüfen.") });
      const problem = parsed.data.url ? checkUrl(parsed.data.url) : "";
      if (problem) return res.status(422).json({ error: problem });
      const c = await db.connect();
      let saved, secret;
      try {
        await c.query("BEGIN");
        const current = (
          await c.query(
            "SELECT * FROM webhooks WHERE id=$1 AND team_id=$2 FOR UPDATE",
            [req.params.hook, req.params.id],
          )
        ).rows[0];
        if (!current) {
          await c.query("ROLLBACK");
          return res.status(404).json({ error: uiText("Webhook nicht gefunden.") });
        }
        if (parsed.data.rotateSecret)
          secret = "whsec_" + randomBytes(24).toString("base64url");
        saved = (
          await c.query(
            "UPDATE webhooks SET url=$1, events=$2, active=$3, secret=$4, failures=CASE WHEN $3 AND NOT active THEN 0 ELSE failures END WHERE id=$5 RETURNING *",
            [
              parsed.data.url ?? current.url,
              JSON.stringify(parsed.data.events ?? current.events),
              parsed.data.active ?? current.active,
              secret ? webhooks.seal(secret) : current.secret,
              current.id,
            ],
          )
        ).rows[0];
        await audit(
          c,
          req,
          "webhook.updated",
          saved,
          [
            parsed.data.url && "webhookUrl",
            parsed.data.events && "webhookEvents",
            parsed.data.active !== undefined && "webhookActive",
            secret && "webhookSecret",
          ].filter(Boolean),
        );
        await c.query("COMMIT");
      } catch (error) {
        await c.query("ROLLBACK");
        throw error;
      } finally {
        c.release();
      }
      res.json({ ...view(saved), ...(secret ? { secret } : {}) });
    },
  );
  app.delete(
    "/api/teams/:id/webhooks/:hook",
    needUser,
    owner,
    async (req, res) => {
      const c = await db.connect();
      try {
        await c.query("BEGIN");
        const removed = (
          await c.query(
            "DELETE FROM webhooks WHERE id=$1 AND team_id=$2 RETURNING *",
            [req.params.hook, req.params.id],
          )
        ).rows[0];
        if (!removed) {
          await c.query("ROLLBACK");
          return res.status(404).json({ error: uiText("Webhook nicht gefunden.") });
        }
        await audit(c, req, "webhook.deleted", removed, []);
        await c.query("COMMIT");
      } catch (error) {
        await c.query("ROLLBACK");
        throw error;
      } finally {
        c.release();
      }
      res.json({ ok: true });
    },
  );
  // Test delivery: sent right away, result returned.
  app.post(
    "/api/teams/:id/webhooks/:hook/test",
    needUser,
    owner,
    async (req, res) => {
      const hook = (
        await db.query(
          "SELECT w.*, t.name AS team_name FROM webhooks w JOIN teams t ON t.id=w.team_id WHERE w.id=$1 AND w.team_id=$2",
          [req.params.hook, req.params.id],
        )
      ).rows[0];
      if (!hook)
        return res.status(404).json({ error: uiText("Webhook nicht gefunden.") });
      const id = randomUUID(),
        at = Date.now();
      const payload = {
        id,
        event: "ping",
        createdAt: new Date(at).toISOString(),
        team: { id: req.params.id, name: hook.team_name },
        data: { message: uiText("Testnachricht aus WiBo") },
      };
      await db.query(
        "INSERT INTO webhook_deliveries (id,webhook_id,event,payload,status,attempts,next_attempt,created) VALUES ($1,$2,'ping',$3,'pending',$4,$5,$5)",
        // A test is tried once: it starts at the last retry stage.
        [id, hook.id, JSON.stringify(payload), 5, at],
      );
      const result = await webhooks.attempt({
        id,
        webhook_id: hook.id,
        event: "ping",
        payload,
        attempts: 5,
        url: hook.url,
        secret: hook.secret,
      });
      res.json(result);
    },
  );
}
