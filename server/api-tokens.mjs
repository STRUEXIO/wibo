import { uiText } from "../shared/i18n.mjs";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { recordAudit } from "./audit.mjs";

const hash = (s) => createHash("sha256").update(s).digest("hex");
export const TOKEN_PATTERN = /^Bearer (wibo_pat_[A-Za-z0-9_-]{40,60})$/;
export const bearer = (req) =>
  TOKEN_PATTERN.exec(req.headers.authorization || "")?.[1];

/**
 * Personal API tokens: act as the user in their teams and boards, without
 * access to administration and account security. Read tokens only read.
 */
export async function tokenIdentity(req, query, now = Date.now()) {
  const token = bearer(req);
  if (!token) return undefined;
  const row = (
    await query(
      `SELECT u.*, t.id AS token_id, t.scope AS token_scope, t.last_used AS token_used
         FROM api_tokens t
         JOIN users u ON u.id=t.user_id
         JOIN auth_settings a ON a.id=1
        WHERE t.token_hash=$1 AND (t.expires IS NULL OR t.expires>$2)
          AND u.disabled=false AND a.api_tokens=true`,
      [hash(token), now],
    )
  ).rows[0];
  if (!row) return null;
  req.apiToken = { id: row.token_id, scope: row.token_scope };
  if (!row.token_used || now - Number(row.token_used) > 60000)
    await query("UPDATE api_tokens SET last_used=$1 WHERE id=$2", [
      now,
      row.token_id,
    ]).catch(() => {});
  const { token_id, token_scope, token_used, ...user } = row;
  // Defence in depth: a token never carries administrator rights, even if a
  // route slipped past the path guard.
  return { ...user, admin: false };
}

const forbidden = [
  /^\/api\/admin(\/|$)/,
  /^\/api\/account(\/|$)/,
  /^\/api\/users(\/|$)/,
  /^\/api\/auth(\/|$)/,
  /^\/api\/(setup|login|logout|password|reset)(\/|$)/,
];
/**
 * The path as the router sees it: Express matches routes case-insensitively
 * and decodes nothing before matching, so compare a lower-cased, decoded
 * path with collapsed slashes (anything undecodable counts as forbidden).
 */
export function guardedPath(url) {
  const raw = String(url).split("?")[0].split("#")[0];
  let path;
  try {
    path = decodeURIComponent(raw);
  } catch {
    return undefined;
  }
  return path.toLowerCase().replace(/\/{2,}/g, "/");
}
/** Limits what a token may do (after identity resolved it). */
export function tokenGuard(req, res, next) {
  if (!bearer(req)) return next();
  if (!req.apiToken)
    return res
      .status(401)
      .json({ error: uiText("API-Zugang ungültig, abgelaufen oder abgeschaltet.") });
  const path = guardedPath(req.originalUrl);
  if (path === undefined || forbidden.some((pattern) => pattern.test(path)))
    return res.status(403).json({
      error:
        uiText("Mit einem API-Zugang sind Administration und Kontoeinstellungen nicht erreichbar."),
    });
  if (
    req.apiToken.scope !== "write" &&
    !["GET", "HEAD", "OPTIONS"].includes(req.method)
  )
    return res.status(403).json({ error: uiText("Dieser API-Zugang darf nur lesen.") });
  next();
}

const input = z
  .object({
    name: z.string().trim().min(1).max(60),
    scope: z.enum(["read", "write"]),
    days: z.number().int().min(1).max(730).nullable(),
  })
  .strict();

export function registerApiTokens(app, { db, needUser, admin }) {
  const view = (r) => ({
    id: r.id,
    name: r.name,
    scope: r.scope,
    created: Number(r.created),
    expires: r.expires ? Number(r.expires) : null,
    lastUsed: r.last_used ? Number(r.last_used) : null,
  });
  app.get("/api/account/tokens", needUser, async (req, res) => {
    const enabled = (
      await db.query("SELECT api_tokens FROM auth_settings WHERE id=1")
    ).rows[0]?.api_tokens;
    res.setHeader("Cache-Control", "no-store");
    res.json({
      enabled: enabled !== false,
      tokens: (
        await db.query(
          "SELECT * FROM api_tokens WHERE user_id=$1 ORDER BY created DESC",
          [req.user.id],
        )
      ).rows.map(view),
    });
  });
  app.post("/api/account/tokens", needUser, async (req, res) => {
    const parsed = input.safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({
        error: uiText("Name (1–60 Zeichen), Recht und Gültigkeit (1–730 Tage) prüfen."),
      });
    const { name, scope, days } = parsed.data;
    const settings = (
      await db.query("SELECT api_tokens FROM auth_settings WHERE id=1")
    ).rows[0];
    if (settings?.api_tokens === false)
      return res.status(403).json({
        error: uiText("API-Zugänge sind auf dieser Instanz abgeschaltet."),
      });
    const count = (
      await db.query(
        "SELECT count(*)::int AS n FROM api_tokens WHERE user_id=$1",
        [req.user.id],
      )
    ).rows[0].n;
    if (count >= 20)
      return res
        .status(422)
        .json({ error: uiText("Höchstens 20 API-Zugänge pro Konto.") });
    const token = "wibo_pat_" + randomBytes(32).toString("base64url");
    const now = Date.now();
    const row = {
      id: randomUUID(),
      name,
      scope,
      created: now,
      expires: days ? now + days * 86400000 : null,
      last_used: null,
    };
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query(
        "INSERT INTO api_tokens (id,user_id,name,token_hash,scope,created,expires) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [row.id, req.user.id, name, hash(token), scope, now, row.expires],
      );
      await recordAudit(c, {
        action: "api.token.created",
        actor: req.user,
        target: { id: req.user.id, name: req.user.name },
        fields: [],
      });
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
    res.status(201).json({ ...view(row), token });
  });
  app.delete("/api/account/tokens/:id", needUser, async (req, res) => {
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      const removed = (
        await c.query(
          "DELETE FROM api_tokens WHERE id=$1 AND user_id=$2 RETURNING id",
          [req.params.id, req.user.id],
        )
      ).rows.length;
      if (!removed) {
        await c.query("ROLLBACK");
        return res.status(404).json({ error: uiText("API-Zugang nicht gefunden.") });
      }
      await recordAudit(c, {
        action: "api.token.revoked",
        actor: req.user,
        target: { id: req.user.id, name: req.user.name },
        fields: [],
      });
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
    res.json({ ok: true });
  });
  // Instance switch for administrators.
  app.get("/api/admin/api", needUser, admin, async (req, res) => {
    const row = (
      await db.query(
        "SELECT a.api_tokens, (SELECT count(*)::int FROM api_tokens) AS tokens FROM auth_settings a WHERE a.id=1",
      )
    ).rows[0];
    res.json({ enabled: row?.api_tokens !== false, tokens: row?.tokens ?? 0 });
  });
  app.put("/api/admin/api", needUser, admin, async (req, res) => {
    const parsed = z
      .object({ enabled: z.boolean() })
      .strict()
      .safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: uiText("Eingabe prüfen.") });
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query("UPDATE auth_settings SET api_tokens=$1 WHERE id=1", [
        parsed.data.enabled,
      ]);
      await recordAudit(c, {
        action: "instance.api",
        actor: req.user,
        target: { id: "instance", name: uiText("API-Zugänge") },
        fields: ["apiTokens"],
      });
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
    res.json({ enabled: parsed.data.enabled });
  });
}
