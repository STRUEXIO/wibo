import { languageMiddleware } from "./language.mjs";
import { uiText } from "../shared/i18n.mjs";
import {
  createPrivacy,
  projectBoard,
  protectedBoard,
  privacyOwner,
} from "./privacy.mjs";
import { privacyBarrier } from "./privacy-barrier.mjs";
import { createNotifications } from "./notifications.mjs";
import { boardCapabilities } from "../shared/permissions.mjs";
import express from "express";
import {
  canEdit,
  canComment,
  effectiveBoardRole,
} from "../shared/permissions.mjs";
import { boardPermissions } from "./board-permissions.mjs";
import helmet from "helmet";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { WebSocketServer } from "ws";
import { createServer } from "node:http";
import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt as scryptCb,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { parseCookie as parse, stringifySetCookie } from "cookie";
import { z } from "zod";
import { sceneSchema, mergeScene, sceneChanges } from "./scene.mjs";
import { prepareImage } from "./images.mjs";
import { registerMedia } from "./media.mjs";
import { isAssetItem, mediaMatches } from "../shared/media.mjs";
import { fileRenameInput, renamedFileName } from "../shared/file-names.mjs";
import { registerTemplates } from "./templates.mjs";
import { storeAsset, sendAsset } from "./asset-store.mjs";
import { systemStatus, assetUsage } from "./system-status.mjs";
import { backupStatus } from "./backup-service.mjs";
import { createBackupAlerts } from "./backup-alerts.mjs";
import { createOffsite, registerOffsite } from "./offsite.mjs";
import { createOpsAlerts, diskState } from "./ops-alerts.mjs";
import { readSchemaVersion } from "./schema-version.mjs";
import { registerSso } from "./auth-sso.mjs";
import { registerPasskeys } from "./passkeys.mjs";
import { registerSearch } from "./search.mjs";
import { registerBoardArchive } from "./board-archive.mjs";
import {
  bearer,
  registerApiTokens,
  tokenGuard,
  tokenIdentity,
} from "./api-tokens.mjs";
import { createWebhooks, registerWebhooks } from "./webhooks.mjs";
import { registerMiroImport } from "./miro-import.mjs";
import {
  assertStorage,
  createStorageCleanup,
  teamUsage,
} from "./storage-cleanup.mjs";
import { registerOrganization } from "./organization.mjs";
import { registerAccounts } from "./accounts.mjs";
import { registerTeamMembers } from "./team-members.mjs";
import { registerInvites } from "./invites.mjs";
import { guestProfiles } from "./guest-profile.mjs";
import { registerVersions } from "./versions.mjs";
import { presenceHub } from "./presence.mjs";
import { liveTransport } from "./live-transport.mjs";
import { registerSettings } from "./settings.mjs";
import { registerMailActions } from "./mail-actions.mjs";
import { registerAudit, recordAudit } from "./audit.mjs";
import { createMailQueue, registerMailQueue } from "./mail-queue.mjs";
import { changeTimer, emptyTimer, timerCommand } from "../shared/timer.mjs";
import {
  agendaFrames,
  changeFlow,
  emptyFlow,
  flowCommand,
} from "../shared/flow.mjs";
import {
  changeVoting,
  emptyVoting,
  votingCommand,
  votingSnapshot,
} from "../shared/voting.mjs";
import {
  changeComments,
  emptyComments,
  commentCommand,
} from "../shared/comments.mjs";
const scrypt = promisify(scryptCb),
  hash = (s) => createHash("sha256").update(s).digest("hex"),
  token = () => randomBytes(32).toString("hex");
const serialize = (name, value, options) =>
  stringifySetCookie({ name, value, ...options });
const name = z.string().trim().min(1).max(120),
  email = z
    .string()
    .email()
    .transform((s) => s.toLowerCase()),
  password = z.string().min(12).max(128);
async function passwordHash(p) {
  const salt = token();
  return salt + ":" + (await scrypt(p, salt, 64)).toString("hex");
}
async function verify(p, stored) {
  // Accounts created through single sign-on have no password ("!").
  if (!stored || !stored.includes(":")) return false;
  const [salt, key] = stored.split(":");
  return timingSafeEqual(Buffer.from(key, "hex"), await scrypt(p, salt, 64));
}
// Default: honour X-Forwarded-For only from loopback/private peers (Docker proxy networks).
// Direct public clients cannot spoof their address; WIBO_TRUST_PROXY overrides it.
export function proxyTrust(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "loopback, linklocal, uniquelocal";
  if (/^(false|off|no|none)$/i.test(raw)) return false;
  if (/^\d+$/.test(raw)) return Number(raw);
  if (/^(true|all)$/i.test(raw))
    throw new Error(
      uiText("WIBO_TRUST_PROXY=true würde gefälschte Clientadressen akzeptieren. Anzahl der Proxys oder Netze angeben."),
    );
  return raw;
}
export function createApp(
  db,
  {
    origin = "http://localhost:5173",
    setupKey,
    production = false,
    assetStore,
    trustProxy,
    backupDir,
    storage = { teamBytes: 0, reserveBytes: 0 },
    storageCleanup = false,
    offsiteAdapter,
    webhookOptions = {},
    miroOptions,
  } = {},
) {
  if (!setupKey || setupKey.length < 16)
    throw new Error(uiText("WIBO_SETUP_KEY muss mindestens 16 Zeichen haben."));
  const app = express(),
    server = createServer(app),
    wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  // Rate limits must key on the real client behind a reverse proxy, not on the proxy.
  const trusted = proxyTrust(trustProxy);
  app.set("trust proxy", trusted);
  // An explicitly disabled proxy trust is an operator decision, not a misconfiguration.
  const limiter = (options) =>
    rateLimit({
      ...options,
      validate: { xForwardedForHeader: trusted !== false },
    });
  const transport = liveTransport();
  const guests = guestProfiles(setupKey, production);
  const query = (sql, args = []) => db.query(sql, args),
    one = async (sql, args, connection = db) =>
      (await connection.query(sql, args)).rows[0];
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "blob:"],
          fontSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
          workerSrc: ["'self'", "blob:"],
          objectSrc: ["'none'"],
          frameSrc: ["'none'"],
          upgradeInsecureRequests: production ? [] : null,
        },
      },
    }),
  );
  // Many participants often share one address (school, office, NAT). The API
  // limit therefore applies per browser session; a higher ceiling per address
  // still bounds clients that discard their cookies.
  const clientKey = (req) => {
    const apiToken = bearer(req);
    if (apiToken) return "t:" + hash(apiToken).slice(0, 32);
    const cookies = parse(req.headers.cookie || "");
    const id = cookies.wibo || cookies.wibo_guest_profile;
    return id ? "c:" + hash(id).slice(0, 32) : "ip:" + ipKeyGenerator(req.ip);
  };
  app.use("/api", languageMiddleware);
  app.use("/api", limiter({ windowMs: 60000, limit: 3000 }));
  app.use(
    "/api",
    limiter({ windowMs: 60000, limit: 600, keyGenerator: clientKey }),
  );
  app.use((req, res, next) => {
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin !== origin &&
      // API clients authenticate with a token header, never with cookies.
      !(bearer(req) && !req.headers.cookie)
    )
      return res.status(403).json({ error: uiText("Ungültiger Ursprung.") });
    next();
  });
  app.use(express.json({ limit: "12mb" }));
  async function identity(req, connection = db) {
    if (bearer(req))
      return tokenIdentity(req, (sql, values) => connection.query(sql, values));
    let t;
    try {
      t = parse(req.headers.cookie || "").wibo;
    } catch {
      return null;
    }
    return t
      ? one(
          "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires>$2 AND u.disabled=false",
          [hash(t), Date.now()],
          connection,
        )
      : null;
  }
  app.use("/api", async (req, res, next) => {
    try {
      req.user = await identity(req);
      next();
    } catch (e) {
      next(e);
    }
  });
  app.use("/api", tokenGuard);
  const privacy = createPrivacy({
    db,
    access,
    identity,
    guests,
    broadcast,
    invalidateLive(id) {
      for (const ws of wss.clients)
        if (ws.boardId === id) {
          ws.liveAuth = null;
          ws.liveAuthPending = undefined;
          transport.close(ws, 1012, uiText("Sichtbarkeit geändert"));
        }
    },
  });
  app.use("/api", privacyBarrier());
  app.use("/api", privacy.guard);
  const needUser = (req, res, next) =>
    req.user ? next() : res.status(401).json({ error: uiText("Bitte anmelden.") });
  async function session(res, user) {
    const t = token();
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      const current = (
        await c.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [user.id])
      ).rows[0];
      if (
        !current ||
        current.disabled ||
        (user.password &&
          (current.password !== user.password ||
            current.revision !== user.revision))
      )
        throw Object.assign(new Error(uiText("Bitte erneut anmelden.")), {
          status: 401,
        });
      await c.query("INSERT INTO sessions VALUES ($1,$2,$3)", [
        hash(t),
        user.id,
        Date.now() + 7 * 86400000,
      ]);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    res.setHeader(
      "Set-Cookie",
      serialize("wibo", t, {
        httpOnly: true,
        sameSite: "strict",
        secure: production,
        path: "/",
        maxAge: 604800,
      }),
    );
  }
  const safe = (u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    admin: u.admin,
    disabled: u.disabled ?? false,
    revision: u.revision ?? 0,
  });
  const readStatus = systemStatus(db, assetStore);
  const webhooks = createWebhooks(db, {
    setupKey,
    origin,
    ...webhookOptions,
  });
  const cleanup = createStorageCleanup(db, assetStore, {
    autoStart: storageCleanup,
  });
  app.get("/api/health", async (req, res) => {
    const status = await readStatus();
    res.setHeader("Cache-Control", "no-store");
    res
      .status(status.ready ? 200 : 503)
      .json({ ok: status.ready, version: status.version });
  });
  app.get("/api/admin/system", needUser, async (req, res) => {
    if (!req.user.admin) return res.sendStatus(403);
    res.setHeader("Cache-Control", "no-store");
    const status = await readStatus();
    const [usage, backup, offsiteStatus, lastCleanup, teams, mailRows, schema] =
      await Promise.all([
        assetUsage(db),
        backupStatus(backupDir),
        offsite.status(),
        cleanup.last(),
        db.query("SELECT id,name FROM teams ORDER BY name"),
        db.query(
          "SELECT status,COUNT(*) AS count FROM mail_queue WHERE created>$1 GROUP BY status",
          [Date.now() - 7 * 86400000],
        ),
        readSchemaVersion(db),
      ]);
    const mailCounts = Object.fromEntries(
      mailRows.rows.map((r) => [r.status, Number(r.count)]),
    );
    const memory = process.memoryUsage();
    const teamStorage = [];
    for (const team of teams.rows)
      teamStorage.push({
        id: team.id,
        name: team.name,
        bytes: await teamUsage(db, team.id),
      });
    teamStorage.sort((a, b) => b.bytes - a.bytes);
    res.json({
      ...status,
      usage,
      schema,
      process: {
        uptimeSeconds: Math.round(process.uptime()),
        rssBytes: memory.rss,
        heapUsedBytes: memory.heapUsed,
        liveConnections: wss.clients.size,
      },
      disk: diskState(status.files.capacity, storage.reserveBytes),
      mail: {
        failed: mailCounts.failed || 0,
        queued: (mailCounts.queued || 0) + (mailCounts.sending || 0),
        sent: mailCounts.sent || 0,
      },
      backup: { ...backup, offsite: offsiteStatus },
      storage: {
        teamQuotaBytes: storage.teamBytes || null,
        reserveBytes: storage.reserveBytes || null,
        teams: teamStorage.slice(0, 50),
        cleanup: lastCleanup,
      },
    });
  });
  app.post("/api/admin/storage/cleanup", needUser, async (req, res) => {
    if (!(await identity(req))?.admin) return res.sendStatus(403);
    const { dryRun } = z
      .object({ dryRun: z.boolean().optional() })
      .strict()
      .parse(req.body ?? {});
    const result = await cleanup.run({ dryRun: !!dryRun });
    if (!dryRun && result.removed)
      await recordAudit(db, {
        action: "storage.cleanup",
        actor: req.user,
        target: { id: "files", name: uiText("Dateiablage") },
        fields: [],
      });
    res.setHeader("Cache-Control", "no-store");
    res.json(result);
  });
  app.get("/api/session", async (req, res) =>
    res.json({
      user: req.user ? safe(req.user) : null,
      setup: !(await one("SELECT id FROM users LIMIT 1")),
    }),
  );
  const authLimit = limiter({ windowMs: 15 * 60000, limit: 20 });
  // Logins: 10 attempts per account and address, 200 per address in total, so
  // a workshop group behind one router can sign in while guessing stays slow.
  const loginLimits = [
    limiter({ windowMs: 15 * 60000, limit: 200 }),
    limiter({
      windowMs: 15 * 60000,
      limit: 10,
      keyGenerator: (req) =>
        ipKeyGenerator(req.ip) +
        ":" +
        hash(
          String(req.body?.email || "")
            .trim()
            .toLowerCase(),
        ).slice(0, 32),
    }),
  ];
  const mailLimit = limiter({ windowMs: 15 * 60000, limit: 20 });
  const audit = registerAudit(app, { db, needUser, identity });
  const mail = registerSettings(app, {
    db,
    needUser,
    identity,
    secret: setupKey,
    mailLimit,
  });
  const mailQueue = createMailQueue(db, { mail, secret: setupKey, origin });
  const notifications = createNotifications({ db, queue: mailQueue, origin });
  const offsite = createOffsite(db, {
    backupDir,
    setupKey,
    autoStart: !!backupDir,
    ...(offsiteAdapter ? { adapter: offsiteAdapter } : {}),
  });
  registerOffsite(app, { db, needUser, identity, offsite, backupDir });
  const opsAlerts = createOpsAlerts(db, {
    queue: mailQueue,
    origin,
    reserveBytes: storage.reserveBytes,
    readCapacity: async () => (await readStatus()).files.capacity,
    // Only for deployed instances with a file volume (not in tests).
    autoStart: !!backupDir && !!assetStore,
  });
  const backupAlerts = createBackupAlerts(db, {
    queue: mailQueue,
    backupDir,
    origin,
    offsiteStatus: () => offsite.status(),
  });
  registerMailQueue(app, {
    db,
    needUser,
    identity,
    mail,
    queue: mailQueue,
    mailLimit,
  });
  const mailActions = registerMailActions(app, {
    db,
    needUser,
    identity,
    mail,
    queue: mailQueue,
    origin,
    token,
    hash,
    passwordHash,
    recheck,
    mailLimit,
    authLimit,
  });
  app.post("/api/setup", authLimit, async (req, res) => {
    const input = z
      .object({ name, email, password, key: z.string() })
      .parse(req.body);
    if (hash(input.key) !== hash(setupKey))
      return res.status(403).json({ error: uiText("Einrichtungsschlüssel ungültig.") });
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query("LOCK TABLE users IN EXCLUSIVE MODE");
      if ((await client.query("SELECT id FROM users LIMIT 1")).rows.length) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: uiText("Bereits eingerichtet.") });
      }
      const user = { id: randomUUID(), ...input, admin: true };
      await client.query(
        "INSERT INTO users (id,email,name,password,admin) VALUES ($1,$2,$3,$4,true)",
        [user.id, input.email, input.name, await passwordHash(input.password)],
      );
      const team = randomUUID();
      await client.query("INSERT INTO teams VALUES ($1,$2)", [
        team,
        uiText("Unser Team"),
      ]);
      await client.query(
        "INSERT INTO members (team_id,user_id,role) VALUES ($1,$2,$3)",
        [team, user.id, "owner"],
      );
      await recordAudit(client, {
        action: "instance.created",
        actor: user,
        target: { id: "instance", name: uiText("Instanz") },
        fields: [],
      });
      await client.query("COMMIT");
      await session(res, { id: user.id });
      res.json(safe(user));
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  });
  app.post("/api/login", ...loginLimits, async (req, res) => {
    const input = z
      .object({ email, password: z.string().max(128) })
      .parse(req.body);
    const u = await one("SELECT * FROM users WHERE email=$1", [input.email]);
    if (!u || u.disabled || !(await verify(input.password, u.password)))
      return res
        .status(401)
        .json({ error: uiText("E-Mail oder Passwort stimmt nicht.") });
    await session(res, u);
    res.json(safe(u));
  });
  registerSso(app, {
    db,
    needUser,
    identity,
    session,
    origin,
    setupKey,
    production,
    // Per address 200 / 15 min: a whole group behind one router can sign in.
    authLimit: loginLimits[0],
  });
  registerPasskeys(app, {
    db,
    needUser,
    session,
    origin,
    production,
    // Per address 200 / 15 min: a whole group behind one router can sign in.
    authLimit: loginLimits[0],
  });
  registerSearch(app, { db, needUser });
  app.post("/api/logout", async (req, res) => {
    const t = parse(req.headers.cookie || "").wibo;
    if (t) await query("DELETE FROM sessions WHERE token=$1", [hash(t)]);
    res.setHeader(
      "Set-Cookie",
      serialize("wibo", "", { path: "/", maxAge: 0 }),
    );
    res.json({ ok: true });
  });
  app.get("/api/teams", needUser, async (req, res) =>
    res.json(
      (
        await query(
          "SELECT t.*,m.role FROM teams t JOIN members m ON m.team_id=t.id WHERE m.user_id=$1",
          [req.user.id],
        )
      ).rows,
    ),
  );
  app.post("/api/teams", needUser, async (req, res) => {
    const input = z.object({ name }).parse(req.body),
      id = randomUUID();
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
      if (!(await identity(req)))
        throw Object.assign(new Error(uiText("Bitte erneut anmelden.")), {
          status: 401,
        });
      await c.query("INSERT INTO teams VALUES ($1,$2)", [id, input.name]);
      await c.query(
        "INSERT INTO members (team_id,user_id,role) VALUES ($1,$2,$3)",
        [id, req.user.id, "owner"],
      );
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    res.status(201).json({ id, ...input, role: "owner" });
  });
  async function teamRole(req, id, connection = db) {
    return req.user
      ? (
          await one(
            "SELECT role FROM members WHERE team_id=$1 AND user_id=$2",
            [id, req.user.id],
            connection,
          )
        )?.role
      : null;
  }
  const permissions = boardPermissions({
    db,
    identity,
    teamRole,
    refreshMember,
  });
  const memberBoardRole = permissions.memberRole;
  const memberCapability = permissions.memberCapability;
  permissions.register(app, needUser);
  registerTemplates(app, {
    db,
    assetStore,
    needUser,
    identity,
    teamRole,
    memberBoardRole,
    memberCapability,
    webhooks,
  });
  registerOrganization(app, {
    db,
    needUser,
    identity,
    teamRole,
    memberBoardRole,
    memberCapability,
    broadcast,
  });
  registerVersions(app, {
    db,
    assetStore,
    needUser,
    identity,
    teamRole,
    memberBoardRole,
    memberCapability,
    broadcast,
  });
  registerTeamMembers(app, { db, needUser, identity, teamRole, refreshMember });
  app.get("/api/users", needUser, async (req, res) => {
    if (!req.user.admin) return res.sendStatus(403);
    res.setHeader("Cache-Control", "no-store");
    res.json(
      (
        await query(
          "SELECT id,name,email,admin,disabled,revision FROM users ORDER BY name",
        )
      ).rows,
    );
  });
  app.post("/api/users", needUser, async (req, res) => {
    if (!req.user.admin) return res.sendStatus(403);
    const input = z.object({ name, email, password }).parse(req.body),
      id = randomUUID();
    const hashed = await passwordHash(input.password),
      c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
      const actor = await identity(req, c);
      if (!actor?.admin)
        throw Object.assign(
          new Error(uiText("Administrationszugriff nicht mehr verfügbar.")),
          { status: 403 },
        );
      await c.query(
        "INSERT INTO users (id,email,name,password,admin) VALUES ($1,$2,$3,$4,false)",
        [id, input.email, input.name, hashed],
      );
      await recordAudit(c, {
        action: "user.created",
        actor,
        target: { id, name: input.name },
        fields: [],
      });
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    res.status(201).json({ id, name: input.name, email: input.email });
  });
  registerAccounts(app, {
    db,
    needUser,
    identity,
    safe,
    verify,
    passwordHash,
    recheck,
    authLimit,
    clearSessionCookie: (res) =>
      res.setHeader(
        "Set-Cookie",
        serialize("wibo", "", { path: "/", maxAge: 0 }),
      ),
  });
  app.get("/api/teams/:id/boards", needUser, async (req, res) => {
    const inherited = await teamRole(req, req.params.id);
    if (!inherited) return res.sendStatus(403);
    res.setHeader("Cache-Control", "no-store");
    res.json(
      (
        await query(
          "SELECT b.id,b.title,b.updated,b.project_id,b.metadata_version,f.board_id AS favorite_id,p.role AS override_role,p.capabilities AS custom_capabilities FROM boards b LEFT JOIN board_favorites f ON f.board_id=b.id AND f.user_id=$2 LEFT JOIN board_permissions p ON p.board_id=b.id AND p.user_id=$2 WHERE b.team_id=$1 ORDER BY b.updated DESC",
          [req.params.id, req.user.id],
        )
      ).rows
        .filter((row) => effectiveBoardRole(inherited, row.override_role))
        .map(({ favorite_id, override_role, custom_capabilities, ...row }) => ({
          ...row,
          role: effectiveBoardRole(inherited, override_role),
          canEdit: boardCapabilities(
            effectiveBoardRole(inherited, override_role),
            override_role ? custom_capabilities : null,
          ).content,
          updated: Number(row.updated),
          favorite: !!favorite_id,
        })),
    );
  });
  app.post("/api/teams/:id/boards", needUser, async (req, res) => {
    if (!["owner", "editor"].includes(await teamRole(req, req.params.id)))
      return res.sendStatus(403);
    const input = z
        .object({ title: name, projectId: z.uuid().nullable().optional() })
        .strict()
        .parse(req.body),
      id = randomUUID();
    if (
      input.projectId &&
      !(await one("SELECT id FROM projects WHERE id=$1 AND team_id=$2", [
        input.projectId,
        req.params.id,
      ]))
    )
      return res
        .status(422)
        .json({ error: uiText("Das Projekt gehört nicht zu diesem Team.") });
    await query(
      "INSERT INTO boards (id,team_id,title,updated,project_id) VALUES ($1,$2,$3,$4,$5)",
      [id, req.params.id, input.title, Date.now(), input.projectId || null],
    );
    webhooks.board("board.created", {
      id,
      team_id: req.params.id,
      title: input.title,
    });
    res.status(201).json({ id, ...input });
  });
  async function access(req, id, connection = db) {
    const board = await one(
      "SELECT * FROM boards WHERE id=$1",
      [id],
      connection,
    );
    if (!board) return null;
    const role = await teamRole(req, board.team_id, connection);
    if (role) {
      const effective = await permissions.memberAccess(
        req,
        id,
        board.team_id,
        connection,
      );
      return effective.role ? protectAccess({ board, ...effective }) : null;
    }
    const guest = req.headers["x-guest-token"];
    if (typeof guest === "string") {
      const invite = await one(
        "SELECT role FROM invites WHERE token=$1 AND board_id=$2 AND expires>$3",
        [hash(guest), id, Date.now()],
        connection,
      );
      if (invite)
        return protectAccess({
          board,
          role: invite.role,
          capabilities: boardCapabilities(invite.role),
        });
    }
    return null;
  }
  function protectAccess(a) {
    const restricted = protectedBoard(a.board);
    return {
      ...a,
      privacyProtected: restricted,
      originalCapabilities: a.capabilities,
      capabilities: restricted ? boardCapabilities("viewer") : a.capabilities,
    };
  }
  const boardAccess = async (req, res, next) => {
    req.access = await access(req, req.params.id);
    if (!req.access)
      return res.status(403).json({ error: uiText("Kein Zugriff auf dieses Board.") });
    if (!req.user) req.guestProfile = guests.read(req);
    next();
  };
  notifications.register(app, { needUser, boardAccess });
  privacy.register(app, { boardAccess });
  const requireCapability = (key) => (req, res, next) =>
    req.access.capabilities[key]
      ? next()
      : res.status(403).json({ error: uiText("Dieses Board ist schreibgeschützt.") });
  const edit = requireCapability("content"),
    manageFiles = requireCapability("files"),
    workshop = requireCapability("workshop");
  async function authorizeBoardWrite(req, c, key = "content") {
    // Shared: board writes run in parallel; account and permission changes take
    // this row exclusively and therefore never interleave with a write check.
    await c.query("SELECT id FROM account_guard WHERE id=1 FOR SHARE");
    req.user = await identity(req, c);
    const current = await access(req, req.params.id, c);
    if (!current || !current.capabilities[key])
      throw Object.assign(
        new Error(uiText("Für diese Aktion fehlen die Boardrechte.")),
        { status: 403 },
      );
  }
  async function boardWrite(req, fn, key = "content") {
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await authorizeBoardWrite(req, c, key);
      const result = await fn(c);
      await c.query("COMMIT");
      return result;
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
  }
  app.get("/api/boards/:id", boardAccess, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const projected = projectBoard(req.access.board, privacyOwner(req.access));
    res.json({
      ...projected,
      privacy: {
        ...projected.privacy,
        canCollect: req.access.originalCapabilities.content,
      },
      role: req.access.role,
      capabilities: req.access.capabilities,
      currentAccountId: req.user?.id ?? null,
      guestProfile: req.user
        ? null
        : guests.publicProfile(guests.ensure(req, res)),
      canUseVersions:
        !protectedBoard(req.access.board) &&
        !!(await teamRole(req, req.access.board.team_id)),
      canCreateBoards: canEdit(await teamRole(req, req.access.board.team_id)),
    });
  });
  app.put("/api/boards/:id/guest-profile", boardAccess, (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.user)
      return res
        .status(403)
        .json({ error: uiText("Bitte deinen Kontonamen unter Mein Konto ändern.") });
    const profile = guests.update(req, res, req.body);
    for (const ws of wss.clients) {
      if (!ws.req.user && guests.read(ws.req)?.id === profile.id) {
        ws.req.guestProfile = profile;
        ws.req.guestName = guests.display(profile);
      }
    }
    res.json(guests.publicProfile(profile));
  });
  app.use("/api/boards/:id/guest-profile", (err, req, res, next) => {
    if (err instanceof z.ZodError)
      return res.status(400).json({
        error:
          uiText("Bitte einen Namen mit höchstens 60 Zeichen ohne Steuerzeichen eingeben oder das Feld leer lassen."),
      });
    next(err);
  });
  app.patch("/api/boards/:id", boardAccess, edit, async (req, res) => {
    const { title } = z.object({ title: name }).parse(req.body);
    const row = await boardWrite(
      req,
      async (c) =>
        (
          await c.query(
            "UPDATE boards SET title=$1,metadata_version=metadata_version+1,updated=$3 WHERE id=$2 RETURNING title,metadata_version",
            [title, req.params.id, Date.now()],
          )
        ).rows[0],
    );
    broadcast(req.params.id, { type: "board-meta", ...row });
    webhooks.board("board.renamed", { ...req.access.board, title: row.title });
    res.json({ ok: true });
  });
  function votingActor(req, res, cookieName = "wibo_voter") {
    if (req.user) return "user:" + req.user.id;
    let value = parse(req.headers.cookie || "")[cookieName];
    if (!/^[a-f0-9]{64}$/.test(value || "")) {
      const profile = guests.read(req);
      if (profile) return "guest:" + hash("profile:" + profile.id);
    }
    if (!/^[a-f0-9]{64}$/.test(value || "")) {
      value = token();
      res.append(
        "Set-Cookie",
        serialize(cookieName, value, {
          httpOnly: true,
          sameSite: "strict",
          secure: production,
          path: "/",
          maxAge: 604800,
        }),
      );
    }
    return "guest:" + hash(value);
  }
  app.get("/api/boards/:id/voting", boardAccess, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const actor = votingActor(req, res);
    const row = await one("SELECT state FROM board_voting WHERE board_id=$1", [
      req.params.id,
    ]);
    res.json(votingSnapshot(row?.state || emptyVoting(), actor));
  });
  app.post(
    "/api/boards/:id/voting",
    boardAccess,
    workshop,
    async (req, res) => {
      const command = votingCommand.safeParse(req.body);
      if (!command.success)
        return res.status(400).json({
          error:
            uiText("Abstimmung prüfen: 2 bis 100 Objekte und 1 bis 20 Punkte pro Person."),
        });
      const actor = votingActor(req, res),
        c = await db.connect();
      let voting;
      try {
        await c.query("BEGIN");
        await authorizeBoardWrite(req, c, "workshop");
        const board = (
          await c.query("SELECT scene FROM boards WHERE id=$1 FOR UPDATE", [
            req.params.id,
          ])
        ).rows[0];
        const row = (
          await c.query("SELECT state FROM board_voting WHERE board_id=$1", [
            req.params.id,
          ])
        ).rows[0];
        voting = changeVoting(
          row?.state || emptyVoting(),
          command.data,
          board.scene.elements,
          Date.now(),
          actor,
          req.user?.name || guests.display(guests.read(req)),
        );
        await c.query(
          "INSERT INTO board_voting (board_id,state) VALUES ($1,$2) ON CONFLICT (board_id) DO UPDATE SET state=EXCLUDED.state",
          [req.params.id, JSON.stringify(voting)],
        );
        await c.query("COMMIT");
      } catch (error) {
        await c.query("ROLLBACK");
        throw error;
      } finally {
        c.release();
      }
      // Never broadcast personalized ballots, including the sender's projection.
      broadcast(req.params.id, { type: "voting", revision: voting.revision });
      res.setHeader("Cache-Control", "no-store");
      res.json(votingSnapshot(voting, actor));
    },
  );
  const commentAuthor = (req, res) =>
    hash(`comment:${req.params.id}:${votingActor(req, res, "wibo_comment")}`);
  app.get("/api/boards/:id/comment-author", boardAccess, (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ actorKey: commentAuthor(req, res) });
  });
  app.get("/api/boards/:id/comments", boardAccess, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const row = await one(
      "SELECT state FROM board_comments WHERE board_id=$1",
      [req.params.id],
    );
    res.json(row?.state || emptyComments());
  });
  app.post("/api/boards/:id/comments", boardAccess, async (req, res) => {
    const command = commentCommand.safeParse(req.body);
    if (!command.success)
      return res.status(400).json({
        error:
          uiText("Kommentar prüfen: 1 bis 2.000 Zeichen und eine gültige Diskussion angeben."),
      });
    const c = await db.connect();
    let comments;
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
      req.user = await identity(req, c);
      const currentAccess = await access(req, req.params.id, c);
      if (
        !currentAccess ||
        !(command.data.action === "resolve"
          ? currentAccess.capabilities.workshop
          : currentAccess.capabilities.comments)
      )
        throw Object.assign(new Error(uiText("Dieses Board ist schreibgeschützt.")), {
          status: 403,
        });
      const board = (
        await c.query("SELECT scene FROM boards WHERE id=$1 FOR UPDATE", [
          req.params.id,
        ])
      ).rows[0];
      const row = (
        await c.query("SELECT state FROM board_comments WHERE board_id=$1", [
          req.params.id,
        ])
      ).rows[0];
      const before = row?.state || emptyComments();
      comments = changeComments(
        before,
        command.data,
        board.scene.elements,
        Date.now(),
        req.user?.name || guests.display(guests.read(req)),
        commentAuthor(req, res),
      );
      await notifications.record(c, {
        boardId: req.params.id,
        actor: req.user,
        before,
        after: comments,
        command: command.data,
      });
      await c.query(
        "INSERT INTO board_comments (board_id,state) VALUES ($1,$2) ON CONFLICT (board_id) DO UPDATE SET state=EXCLUDED.state",
        [req.params.id, JSON.stringify(comments)],
      );
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
    mailQueue.wake();
    broadcast(req.params.id, { type: "comments", comments });
    if (["create", "reply"].includes(command.data.action)) {
      const thread = comments.threads.find(
        (t) =>
          t.id ===
          (command.data.action === "create"
            ? command.data.id
            : command.data.threadId),
      );
      const message = thread?.messages.find((m) => m.id === command.data.id);
      if (thread && message)
        webhooks.board("comment.created", req.access.board, {
          comment: {
            threadId: thread.id,
            objectId: thread.objectId ?? null,
            body: message.body,
            author: message.author ?? req.user?.name ?? uiText("Gast"),
            reply: command.data.action === "reply",
          },
        });
    }
    res.json(comments);
  });
  app.get("/api/boards/:id/timer", boardAccess, async (req, res) => {
    const row = await one("SELECT state FROM board_timers WHERE board_id=$1", [
      req.params.id,
    ]);
    res.json({ timer: row?.state || emptyTimer(), serverNow: Date.now() });
  });
  app.put("/api/boards/:id/timer", boardAccess, workshop, async (req, res) => {
    const command = timerCommand.safeParse(req.body);
    if (!command.success)
      return res.status(400).json({
        error:
          uiText("Timer-Eingabe prüfen: 10 Sekunden bis 120 Minuten und eine gültige Aktion."),
      });
    const c = await db.connect();
    let timer;
    try {
      await c.query("BEGIN");
      await authorizeBoardWrite(req, c, "workshop");
      await c.query("SELECT id FROM boards WHERE id=$1 FOR UPDATE", [
        req.params.id,
      ]);
      const row = (
        await c.query("SELECT state FROM board_timers WHERE board_id=$1", [
          req.params.id,
        ])
      ).rows[0];
      timer = changeTimer(
        row?.state || emptyTimer(),
        command.data,
        Date.now(),
        req.user?.name || guests.display(guests.read(req)),
      );
      await c.query(
        "INSERT INTO board_timers (board_id,state) VALUES ($1,$2) ON CONFLICT (board_id) DO UPDATE SET state=EXCLUDED.state",
        [req.params.id, JSON.stringify(timer)],
      );
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
    const snapshot = { timer, serverNow: Date.now() };
    broadcast(req.params.id, { type: "timer", ...snapshot });
    res.json(snapshot);
  });
  registerBoardArchive(app, {
    db,
    needUser,
    teamRole,
    boardAccess,
    assetStore,
    storage,
    webhooks,
  });
  registerMiroImport(app, {
    db,
    needUser,
    teamRole,
    assetStore,
    storage,
    webhooks,
    prepareImage,
    storeAsset,
    ...(miroOptions || {}),
  });
  registerApiTokens(app, {
    db,
    needUser,
    admin: async (req, res, next) =>
      (await identity(req))?.admin
        ? next()
        : res.status(403).json({ error: uiText("Nur für die Administration.") }),
  });
  registerWebhooks(app, {
    db,
    needUser,
    teamRole,
    webhooks,
    allowPrivate: !!webhookOptions.allowPrivate,
  });
  app.get("/api/boards/:id/flow", boardAccess, async (req, res) => {
    const row = await one("SELECT state FROM board_flow WHERE board_id=$1", [
      req.params.id,
    ]);
    res.json({
      flow: { ...emptyFlow(), ...row?.state },
      serverNow: Date.now(),
    });
  });
  app.put("/api/boards/:id/flow", boardAccess, workshop, async (req, res) => {
    const command = flowCommand.safeParse(req.body);
    if (!command.success)
      return res.status(400).json({
        error: uiText("Ablauf-Eingabe prüfen: Abschnitt, Datum oder Uhrzeit."),
      });
    const c = await db.connect();
    let flow, timer;
    try {
      await c.query("BEGIN");
      await authorizeBoardWrite(req, c, "workshop");
      const board = (
        await c.query("SELECT scene FROM boards WHERE id=$1 FOR UPDATE", [
          req.params.id,
        ])
      ).rows[0];
      const frames = agendaFrames(board.scene.elements || []);
      const row = (
        await c.query("SELECT state FROM board_flow WHERE board_id=$1", [
          req.params.id,
        ])
      ).rows[0];
      const actor = req.user?.name || guests.display(guests.read(req));
      const now = Date.now();
      const result = changeFlow(
        { ...emptyFlow(), ...row?.state },
        command.data,
        now,
        actor,
        frames,
      );
      flow = result.flow;
      await c.query(
        "INSERT INTO board_flow (board_id,state) VALUES ($1,$2) ON CONFLICT (board_id) DO UPDATE SET state=EXCLUDED.state",
        [req.params.id, JSON.stringify(flow)],
      );
      // Entering a section with a planned duration starts the shared timer.
      const minutes = frames.find((f) => f.id === flow.frameId)?.minutes;
      if (result.entered && flow.autoTimer && minutes) {
        const current =
          (
            await c.query("SELECT state FROM board_timers WHERE board_id=$1", [
              req.params.id,
            ])
          ).rows[0]?.state || emptyTimer();
        timer = changeTimer(
          current,
          {
            action: "start",
            revision: current.revision,
            seconds: minutes * 60,
          },
          now,
          actor,
        );
        await c.query(
          "INSERT INTO board_timers (board_id,state) VALUES ($1,$2) ON CONFLICT (board_id) DO UPDATE SET state=EXCLUDED.state",
          [req.params.id, JSON.stringify(timer)],
        );
      }
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
    const serverNow = Date.now();
    if (timer) broadcast(req.params.id, { type: "timer", timer, serverNow });
    broadcast(req.params.id, { type: "flow", flow, serverNow });
    res.json({ flow, serverNow, ...(timer ? { timer } : {}) });
  });
  // Scene saves of one board are coalesced: while a write runs, further saves
  // queue up and are merged in one transaction with a single board rewrite.
  // Each save keeps its own authorization, conflict and validation result.
  const sceneQueues = new Map();
  const statusError = (status, message, extra = {}) =>
    Object.assign(new Error(message), { status, expose: true, ...extra });
  function saveScene(req, incoming) {
    return new Promise((resolve, reject) => {
      const id = req.params.id;
      let queue = sceneQueues.get(id);
      if (!queue) sceneQueues.set(id, (queue = { jobs: [], running: false }));
      queue.jobs.push({ req, incoming, resolve, reject });
      if (!queue.running) void drainScenes(id, queue);
    });
  }
  async function drainScenes(id, queue) {
    queue.running = true;
    while (queue.jobs.length) {
      const batch = queue.jobs.splice(0, 50);
      try {
        await writeScenes(id, batch);
      } catch (error) {
        for (const job of batch) job.reject(error);
      }
    }
    queue.running = false;
    if (sceneQueues.get(id) === queue) sceneQueues.delete(id);
  }
  async function writeScenes(id, batch) {
    const c = await db.connect();
    let original, scene, changes;
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR SHARE");
      original = (
        await c.query("SELECT scene FROM boards WHERE id=$1 FOR UPDATE", [id])
      ).rows[0].scene;
      scene = original;
      let assets;
      for (const job of batch) {
        try {
          job.req.user = await identity(job.req, c);
          const current = await access(job.req, id, c);
          if (!current || !current.capabilities.content)
            throw statusError(403, uiText("Für diese Aktion fehlen die Boardrechte."));
          const next = mergeScene(scene, job.incoming);
          if (
            job.incoming.elements.some((i) => isAssetItem(i) && !i.isDeleted)
          ) {
            assets ??= new Map(
              (
                await c.query(
                  "SELECT id,media_type FROM attachments WHERE board_id=$1",
                  [id],
                )
              ).rows.map((a) => [a.id, a.media_type]),
            );
            if (
              next.elements.some(
                (i) =>
                  isAssetItem(i) &&
                  !i.isDeleted &&
                  !mediaMatches(i, assets.get(i.assetId)),
              )
            )
              throw statusError(
                422,
                uiText("Eine Bild- oder Mediendatei fehlt, hat den falschen Typ oder gehört zu einem anderen Board."),
              );
          }
          if (next.elements.length > 10000)
            throw statusError(
              413,
              uiText("Board-Limit erreicht. Bitte ein weiteres Board verwenden."),
            );
          scene = next;
          job.accepted = true;
        } catch (error) {
          job.error = error;
        }
      }
      changes = sceneChanges(original, scene);
      const files = batch.some(
        (job) => job.accepted && Object.keys(job.incoming.files).length,
      );
      // Nothing new (e.g. repeated saves): no rewrite of the whole board.
      if (changes.elements.length || files) {
        const json = JSON.stringify(scene);
        if (json.length > 12000000) {
          await c.query("ROLLBACK");
          const error = statusError(
            413,
            uiText("Board-Limit erreicht. Bitte ein weiteres Board verwenden."),
          );
          for (const job of batch) job.reject(job.error || error);
          return;
        }
        await c.query("UPDATE boards SET scene=$1,updated=$2 WHERE id=$3", [
          json,
          Date.now(),
          id,
        ]);
      }
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      c.release();
    }
    if (changes.elements.length) {
      broadcast(id, { type: "scene", scene: changes });
      webhooks.boardUpdated(id);
    }
    for (const job of batch) {
      if (job.error) {
        job.reject(job.error);
        continue;
      }
      // Reply with the server state of the sent objects only, not the whole
      // board: clients merge by id and version; live messages carry the rest.
      const sent = new Set(job.incoming.elements.map((item) => item.id));
      job.resolve({
        elements: scene.elements.filter((item) => sent.has(item.id)),
        files: {},
      });
    }
  }
  app.put("/api/boards/:id/scene", boardAccess, edit, async (req, res) => {
    const incoming = sceneSchema.parse(req.body);
    res.json(await saveScene(req, incoming));
  });
  registerInvites(app, {
    secret: setupKey,
    db,
    needUser,
    identity,
    token,
    hash,
    recheck,
    broadcast,
  });
  app.get("/api/boards/:id/storage", boardAccess, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    // Team members only; guests do not learn team-wide figures.
    if (!(await teamRole(req, req.access.board.team_id)))
      return res.json({ quotaBytes: null, usedBytes: null });
    res.json({
      quotaBytes: storage.teamBytes || null,
      usedBytes: storage.teamBytes
        ? await teamUsage(db, req.access.board.team_id)
        : null,
    });
  });
  registerMedia(app, {
    storage,
    db,
    assetStore,
    boardAccess,
    manageFiles,
    boardWrite,
    access,
    production,
    broadcast,
    webhooks,
  });
  app.get("/api/boards/:id/files", boardAccess, async (req, res) =>
    res.json(
      (
        await query(
          "SELECT id,name,size,created,media_type,width,height,revision FROM attachments WHERE board_id=$1 ORDER BY created DESC",
          [req.params.id],
        )
      ).rows,
    ),
  );
  app.post(
    "/api/boards/:id/files",
    boardAccess,
    manageFiles,
    async (req, res) => {
      const input = z
        .object({
          name: z.string().min(1).max(180),
          data: z
            .string()
            .max(7000000)
            .regex(/^[A-Za-z0-9+/]*={0,2}$/),
        })
        .parse(req.body);
      const data = Buffer.from(input.data, "base64");
      if (data.length > 5 * 1024 * 1024) return res.sendStatus(413);
      const id = randomUUID();
      await boardWrite(
        req,
        async (c) => {
          await assertStorage(c, assetStore, storage, {
            teamId: req.access.board.team_id,
            bytes: data.length,
          });
          const stored = await storeAsset(assetStore, data);
          return c.query(
            "INSERT INTO attachments (id,board_id,name,data,size,created,storage_key) VALUES ($1,$2,$3,$4,$5,$6,$7)",
            [
              id,
              req.params.id,
              input.name,
              stored.data,
              data.length,
              Date.now(),
              stored.storage_key,
            ],
          );
        },
        "files",
      );
      broadcast(req.params.id, { type: "files" });
      res.status(201).json({ id });
    },
  );
  app.post(
    "/api/boards/:id/images",
    boardAccess,
    manageFiles,
    async (req, res) => {
      const input = z
        .object({
          name: z.string().min(1).max(180),
          data: z
            .string()
            .max(7000000)
            .regex(/^[A-Za-z0-9+/]*={0,2}$/),
        })
        .parse(req.body);
      const image = await prepareImage(Buffer.from(input.data, "base64")),
        id = randomUUID();
      const name = input.name.replace(/\.[^.]+$/, "").slice(0, 175) + ".webp";
      await boardWrite(
        req,
        async (c) => {
          await assertStorage(c, assetStore, storage, {
            teamId: req.access.board.team_id,
            bytes: image.data.length,
          });
          const stored = await storeAsset(assetStore, image.data);
          return c.query(
            "INSERT INTO attachments (id,board_id,name,data,size,created,media_type,width,height,storage_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
            [
              id,
              req.params.id,
              name,
              stored.data,
              image.data.length,
              Date.now(),
              "image/webp",
              image.width,
              image.height,
              stored.storage_key,
            ],
          );
        },
        "files",
      );
      broadcast(req.params.id, { type: "files" });
      webhooks.board("file.uploaded", req.access.board, {
        file: { id, name, size: image.data.length, mediaType: "image/webp" },
      });
      res.status(201).json({
        id,
        name,
        width: image.width,
        height: image.height,
        media_type: "image/webp",
      });
    },
  );
  app.patch(
    "/api/boards/:id/files/:file",
    boardAccess,
    manageFiles,
    async (req, res) => {
      const parsed = fileRenameInput.safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({
          error:
            uiText("Dateinamen prüfen: 1 bis 180 Zeichen, keine Pfad- oder Steuerzeichen. Ein aktueller Änderungsstand ist erforderlich."),
        });
      const c = await db.connect();
      let result;
      const fail = (error, status) => {
        throw Object.assign(new Error(error), { status });
      };
      try {
        await c.query("BEGIN");
        await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
        req.user = await identity(req, c);
        const currentAccess = await access(req, req.params.id, c);
        if (!currentAccess || !currentAccess.capabilities.files)
          fail(uiText("Dieses Board ist schreibgeschützt."), 403);
        await c.query("SELECT id FROM boards WHERE id=$1 FOR UPDATE", [
          req.params.id,
        ]);
        const previous = (
          await c.query(
            "SELECT id,name,revision FROM attachments WHERE id=$1 AND board_id=$2",
            [req.params.file, req.params.id],
          )
        ).rows[0];
        if (!previous) fail(uiText("Datei nicht mehr vorhanden."), 404);
        if (previous.revision !== parsed.data.revision)
          fail(
            uiText("Diese Datei wurde inzwischen umbenannt. Bitte den aktuellen Namen laden und erneut bearbeiten."),
            409,
          );
        let name;
        try {
          name = renamedFileName(previous.name, parsed.data.stem);
        } catch {
          fail(
            uiText("Dateinamen prüfen: maximal 180 Zeichen einschließlich unveränderter Dateiendung."),
            400,
          );
        }
        result =
          name === previous.name
            ? previous
            : (
                await c.query(
                  "UPDATE attachments SET name=$1,revision=revision+1 WHERE id=$2 AND board_id=$3 RETURNING id,name,revision",
                  [name, previous.id, req.params.id],
                )
              ).rows[0];
        await c.query("COMMIT");
      } catch (error) {
        await c.query("ROLLBACK");
        if (error.status === 400)
          return res.status(400).json({ error: error.message });
        throw error;
      } finally {
        c.release();
      }
      broadcast(req.params.id, { type: "files" });
      res.json(result);
    },
  );
  app.get("/api/boards/:id/images/:file", boardAccess, async (req, res) => {
    const f = await one(
      "SELECT data,storage_key,size FROM attachments WHERE id=$1 AND board_id=$2 AND media_type='image/webp'",
      [req.params.file, req.params.id],
    );
    if (!f) return res.sendStatus(404);
    res.setHeader("Cache-Control", "private, no-store");
    await sendAsset(assetStore, f, res.type("image/webp"));
  });
  app.get("/api/boards/:id/files/:file", boardAccess, async (req, res) => {
    const f = await one(
      "SELECT * FROM attachments WHERE id=$1 AND board_id=$2",
      [req.params.file, req.params.id],
    );
    if (!f) return res.sendStatus(404);
    res.setHeader(
      "Content-Disposition",
      "attachment; filename*=UTF-8''" + encodeURIComponent(f.name),
    );
    await sendAsset(assetStore, f, res.type("application/octet-stream"));
  });
  app.delete(
    "/api/boards/:id/files/:file",
    boardAccess,
    manageFiles,
    async (req, res) => {
      const input = z
        .object({ revision: z.number().int().min(0).optional() })
        .strict()
        .parse(req.body ?? {});
      const c = await db.connect();
      try {
        await c.query("BEGIN");
        await authorizeBoardWrite(req, c, "files");
        const row = (
          await c.query("SELECT scene FROM boards WHERE id=$1 FOR UPDATE", [
            req.params.id,
          ])
        ).rows[0];
        if (
          row.scene.elements.some(
            (i) => isAssetItem(i) && i.assetId === req.params.file,
          )
        ) {
          await c.query("ROLLBACK");
          return res.status(409).json({
            error:
              uiText("Diese Datei wird im Board oder im Wiederherstellungsverlauf verwendet und kann noch nicht entfernt werden."),
          });
        }
        if (input.revision !== undefined) {
          const file = (
            await c.query(
              "SELECT revision FROM attachments WHERE id=$1 AND board_id=$2",
              [req.params.file, req.params.id],
            )
          ).rows[0];
          if (file && file.revision !== input.revision) {
            await c.query("ROLLBACK");
            return res.status(409).json({
              error:
                uiText("Die Datei wurde inzwischen umbenannt. Bitte die Löschung mit dem aktuellen Namen erneut öffnen."),
            });
          }
        }
        await c.query("DELETE FROM attachments WHERE id=$1 AND board_id=$2", [
          req.params.file,
          req.params.id,
        ]);
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
      broadcast(req.params.id, { type: "files" });
      res.json({ ok: true });
    },
  );
  const tickets = new Map();
  app.post("/api/boards/:id/ticket", boardAccess, (req, res) => {
    if (!req.user) req.guestName = guests.display(guests.ensure(req, res));
    const t = token();
    tickets.set(t, { req, id: req.params.id, expires: Date.now() + 30000 });
    res.json({ ticket: t });
  });
  // Live sockets reuse their authorization for a few seconds. Revocations and
  // permission changes still close sockets immediately through recheck().
  const LIVE_AUTH_MS = 5000;
  function liveAccess(ws) {
    if (ws.liveAuth && Date.now() - ws.liveAuth.at < LIVE_AUTH_MS)
      return ws.liveAuth.access;
    ws.liveAuthPending ??= (async () => {
      ws.req.user = await identity(ws.req);
      const allowed = await access(ws.req, ws.boardId);
      ws.liveAuth = { at: Date.now(), access: allowed };
      return allowed;
    })().finally(() => {
      ws.liveAuthPending = undefined;
    });
    return ws.liveAuthPending;
  }
  async function liveTeamRole(ws, allowed) {
    if (ws.liveAuth?.teamRole === undefined)
      ws.liveAuth.teamRole =
        (await teamRole(ws.req, allowed.board.team_id)) || null;
    return ws.liveAuth.teamRole;
  }
  async function broadcast(id, message, teamOnly = false) {
    const payload = JSON.stringify(message);
    const peers = [...wss.clients].filter(
      (ws) => ws.boardId === id && ws.readyState === 1,
    );
    await Promise.all(
      peers.map(async (ws) => {
        try {
          const allowed =
            message.type === "privacy"
              ? await access(ws.req, id)
              : await liveAccess(ws);
          if (
            allowed &&
            protectedBoard(allowed.board) &&
            !["privacy", "board-meta"].includes(message.type)
          )
            return;
          if (!allowed) transport.close(ws, 1008);
          else if (
            !teamOnly ||
            (teamOnly === "owner"
              ? allowed.role === "owner"
              : await liveTeamRole(ws, allowed))
          )
            transport.send(ws, payload);
        } catch {
          transport.close(ws, 1011);
        }
      }),
    );
  }
  async function refreshMember(team, user) {
    const ids = new Set(
      (await query("SELECT id FROM boards WHERE team_id=$1", [team])).rows.map(
        (b) => b.id,
      ),
    );
    for (const ws of wss.clients)
      if (ws.req.user?.id === user && ids.has(ws.boardId))
        transport.close(ws, 1012, uiText("Teamrechte geändert"));
  }
  async function recheck() {
    for (const ws of wss.clients) {
      try {
        ws.req.user = await identity(ws.req);
        const current = await access(ws.req, ws.boardId);
        ws.liveAuth = { at: Date.now(), access: current };
        if (!current) transport.close(ws, 1008);
        else if (
          current.role !== ws.req.access.role ||
          Object.keys(current.capabilities).some(
            (key) =>
              current.capabilities[key] !== ws.req.access.capabilities[key],
          )
        )
          transport.close(ws, 1012, uiText("Boardrechte geändert"));
      } catch {
        transport.close(ws, 1011);
      }
    }
  }
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url, "http://localhost"),
      t = url.searchParams.get("ticket"),
      item = tickets.get(t);
    tickets.delete(t);
    if (
      url.pathname !== "/live" ||
      req.headers.origin !== origin ||
      !item ||
      item.expires < Date.now()
    ) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.req = item.req;
      ws.boardId = item.id;
      wss.emit("connection", ws);
    });
  });
  const presence = presenceHub(wss, (ws) => liveAccess(ws), transport);
  wss.on("connection", (ws) => {
    presence.connect(ws);
    ws.on("error", () => {});
  });
  const interval = setInterval(() => {
    for (const [key, value] of tickets)
      if (value.expires < Date.now()) tickets.delete(key);
    recheck();
  }, 15000);
  interval.unref();
  app.use("/api", (req, res) =>
    res.status(404).json({ error: uiText("Nicht gefunden.") }),
  );
  app.use(express.static("dist"));
  app.get("/{*path}", (req, res) =>
    res.sendFile("index.html", { root: "dist" }),
  );
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof z.ZodError)
      return res.status(400).json({
        error:
          uiText("Eingaben prüfen. Passwort mindestens 12 Zeichen; gültige E-Mail erforderlich."),
      });
    if (err.code === "23505")
      return res.status(409).json({ error: uiText("Eintrag existiert bereits.") });
    if (err.status === 409)
      return res
        .status(409)
        .json({ error: err.message, conflictId: err.conflictId });
    if (err.storage || err.expose)
      return res.status(err.status).json({ error: err.message });
    if (err.status === 413)
      return res.status(413).json({ error: uiText("Datei oder Board zu groß.") });
    if (err.status === 422) return res.status(422).json({ error: err.message });
    if (err.status === 404) return res.status(404).json({ error: err.message });
    if (err.status === 401 || err.status === 403)
      return res.status(err.status).json({ error: err.message });
    console.error("Request failed", err.message);
    res.status(500).json({ error: uiText("Serverfehler. Bitte erneut versuchen.") });
  });
  return {
    app,
    server,
    webhooks,
    close: async () => {
      await audit.stop();
      await mailActions.close();
      await backupAlerts.close();
      await opsAlerts.close();
      await offsite.close();
      await cleanup.close();
      webhooks.stop();
      await mailQueue.close();
      presence.stop();
      transport.stop();
      clearInterval(interval);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
