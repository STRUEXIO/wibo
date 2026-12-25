import { uiText } from "../shared/i18n.mjs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { secretBox } from "./settings.mjs";
import { maxGuestDays } from "../shared/invite-duration.mjs";
import { recordAudit } from "./audit.mjs";
import { registerAdminInvites } from "./admin-invites.mjs";
const settings = {
  label: z.string().trim().min(1).max(100).default(() => uiText("Gastzugang")),
  role: z.enum(["viewer", "commenter", "editor"]),
  hours: z
    .number()
    .int()
    .min(1)
    .max(maxGuestDays * 24)
    .default(168),
};
const create = z.object(settings).strict(),
  replace = z
    .object({ ...settings, revision: z.number().int().nonnegative() })
    .strict(),
  revoke = z.object({ revision: z.number().int().nonnegative() }).strict();
const expiryInput = z
  .object({
    revision: z.number().int().nonnegative(),
    expires: z.number().int().safe().positive(),
  })
  .strict();
const accessInput = z
  .object({ revision: z.number().int().nonnegative(), role: settings.role })
  .strict();
const nameInput = z
  .object({
    revision: z.number().int().nonnegative(),
    label: z.string().trim().min(1).max(100),
  })
  .strict();
const fail = (message, status = 409) => {
  throw Object.assign(new Error(message), { status });
};
const meta = (row) => ({
  id: row.id,
  label: row.label,
  role: row.role,
  created: Number(row.created),
  expires: Number(row.expires),
  revision: row.revision,
  canRetrieve: Boolean(row.sealed_token),
  createdBy: row.created_by_name || "",
});

export function registerInvites(
  app,
  { db, needUser, identity, token, hash, recheck, broadcast, secret },
) {
  const box = secretBox(secret, "guest-links");
  async function guestHistory(c, boardId, before, after) {
    const board = (
      await c.query(
        "SELECT b.id,b.title,t.id AS team_id,t.name AS team_name FROM boards b JOIN teams t ON t.id=b.team_id WHERE b.id=$1",
        [boardId],
      )
    ).rows[0];
    const snapshot = (row) =>
      row
        ? { label: row.label, role: row.role, expires: Number(row.expires) }
        : undefined;
    return {
      teamId: board.team_id,
      teamName: board.team_name,
      boardId: board.id,
      boardTitle: board.title,
      before: snapshot(before),
      after: snapshot(after),
    };
  }
  async function owner(c, req) {
    const actor = await identity(req, c);
    if (!actor) fail(uiText("Bitte erneut anmelden."), 401);
    const row = (
      await c.query(
        "SELECT b.id,m.role FROM boards b JOIN members m ON m.team_id=b.team_id WHERE b.id=$1 AND m.user_id=$2",
        [req.params.id, actor.id],
      )
    ).rows[0];
    if (row?.role !== "owner")
      fail(uiText("Nur Team-Besitzer dürfen Gastlinks verwalten."), 403);
    return actor;
  }
  app.get("/api/boards/:id/invites", needUser, async (req, res) => {
    await owner(db, req);
    res.setHeader("Cache-Control", "no-store");
    res.json(
      (
        await db.query(
          "SELECT id,label,role,created,expires,revision,sealed_token,created_by_name FROM invites WHERE board_id=$1 ORDER BY created DESC,id DESC",
          [req.params.id],
        )
      ).rows.map(meta),
    );
  });
  async function write(req, fn, authorize = owner) {
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
      const actor = await authorize(c, req);
      await c.query("SELECT id FROM boards WHERE id=$1 FOR UPDATE", [
        req.params.id,
      ]);
      const result = await fn(c, actor);
      await c.query("COMMIT");
      return result;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  async function readLink(req, res, authorize = owner) {
    res.setHeader("Cache-Control", "no-store");
    const result = await write(
      req,
      async (c) => {
        const row = (
          await c.query(
            "SELECT id,label,role,created,expires,revision,sealed_token,created_by_name FROM invites WHERE id=$1 AND board_id=$2",
            [req.params.invite, req.params.id],
          )
        ).rows[0];
        if (!row) fail(uiText("Dieser Gastlink ist nicht mehr vorhanden."), 404);
        return { invite: meta(row), now: Date.now() };
      },
      authorize,
    );
    res.json(result);
  }
  app.get("/api/boards/:id/invites/:invite", needUser, (req, res) =>
    readLink(req, res),
  );
  app.get(
    "/api/boards/:id/invites/:invite/link",
    needUser,
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      const revision = z
        .string()
        .regex(/^\d+$/)
        .transform(Number)
        .pipe(z.number().int().nonnegative().safe())
        .parse(req.query.revision);
      const result = await write(req, async (c) => {
        const row = (
          await c.query("SELECT * FROM invites WHERE id=$1 AND board_id=$2", [
            req.params.invite,
            req.params.id,
          ])
        ).rows[0];
        if (!row) fail(uiText("Gastlink nicht gefunden."), 404);
        if (row.revision !== revision)
          fail(
            uiText("Dieser Gastlink wurde inzwischen geändert. Bitte die Liste aktualisieren."),
          );
        if (Number(row.expires) <= Date.now())
          fail(
            uiText("Dieser Gastlink ist abgelaufen. Bitte bei Bedarf ersetzen."),
            410,
          );
        if (!row.sealed_token)
          fail(
            uiText("Dieser ältere Gastlink wurde ohne wiederherstellbaren Schlüssel angelegt. Bitte einmal ersetzen; danach kannst du ihn jederzeit erneut kopieren."),
            422,
          );
        let value;
        try {
          value = box.open(row.sealed_token);
        } catch {
          fail(
            uiText("Der gespeicherte Gastlink kann nicht entschlüsselt werden. Bitte den Link ersetzen."),
            422,
          );
        }
        if (!value || hash(value) !== row.token)
          fail(
            uiText("Der gespeicherte Gastlink ist nicht lesbar. Bitte den Link ersetzen."),
            422,
          );
        return { ...meta(row), token: value };
      });
      res.json(result);
    },
  );
  app.post("/api/boards/:id/invites", needUser, async (req, res) => {
    const input = create.parse(req.body),
      secret = token(),
      id = randomUUID(),
      now = Date.now();
    const result = await write(req, async (c, actor) => {
      const rows = (
        await c.query("SELECT id FROM invites WHERE board_id=$1", [
          req.params.id,
        ])
      ).rows;
      if (rows.length >= 50)
        fail(
          uiText("Maximal 50 Gastlinks pro Board. Bitte nicht mehr benötigte oder abgelaufene Links widerrufen."),
          422,
        );
      const row = {
        id,
        label: input.label,
        role: input.role,
        created: now,
        expires: now + input.hours * 3600000,
        revision: 0,
        sealed_token: box.seal(secret),
        created_by_name: actor.name,
      };
      await c.query(
        "INSERT INTO invites (id,token,board_id,role,expires,label,created,revision,sealed_token,created_by_id,created_by_name) VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$9,$10)",
        [
          id,
          hash(secret),
          req.params.id,
          row.role,
          row.expires,
          row.label,
          now,
          row.sealed_token,
          actor.id,
          actor.name,
        ],
      );
      await recordAudit(c, {
        action: "guest.created",
        guest: await guestHistory(c, req.params.id, undefined, row),
        actor,
        target: { id, name: row.label },
        fields: ["name", "guestAccess", "expires"],
      });
      return row;
    });
    await broadcast(req.params.id, { type: "invites" }, "owner");
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({ ...meta(result), token: secret });
  });
  app.post(
    "/api/boards/:id/invites/:invite/replace",
    needUser,
    async (req, res) => {
      const input = replace.parse(req.body),
        secret = token();
      const result = await write(req, async (c, actor) => {
        const row = (
          await c.query(
            "SELECT id,label,role,expires,revision FROM invites WHERE id=$1 AND board_id=$2",
            [req.params.invite, req.params.id],
          )
        ).rows[0];
        if (!row) fail(uiText("Gastlink nicht gefunden."), 404);
        if (row.revision !== input.revision)
          fail(
            uiText("Dieser Gastlink wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
          );
        const updated = (
          await c.query(
            "UPDATE invites SET token=$1,label=$2,role=$3,expires=$4,revision=revision+1,sealed_token=$7 WHERE id=$5 AND board_id=$6 RETURNING id,label,role,created,expires,revision,sealed_token,created_by_name",
            [
              hash(secret),
              input.label,
              input.role,
              Date.now() + input.hours * 3600000,
              row.id,
              req.params.id,
              box.seal(secret),
            ],
          )
        ).rows[0];
        await recordAudit(c, {
          action: "guest.replaced",
          guest: await guestHistory(c, req.params.id, row, updated),
          actor,
          target: { id: updated.id, name: updated.label },
          fields: ["name", "guestAccess", "expires"],
        });
        return updated;
      });
      await recheck();
      await broadcast(req.params.id, { type: "invites" }, "owner");
      res.setHeader("Cache-Control", "no-store");
      res.json({ ...meta(result), token: secret });
    },
  );
  async function updateExpiry(req, res, authorize = owner) {
    const input = expiryInput.parse(req.body);
    const result = await write(
      req,
      async (c, actor) => {
        const row = (
          await c.query(
            "SELECT id,label,role,created,expires,revision,sealed_token,created_by_name FROM invites WHERE id=$1 AND board_id=$2",
            [req.params.invite, req.params.id],
          )
        ).rows[0];
        if (!row) fail(uiText("Gastlink nicht gefunden."), 404);
        if (row.revision !== input.revision)
          fail(
            uiText("Dieser Gastlink wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
          );
        const now = Date.now();
        if (Number(row.expires) <= now)
          fail(
            uiText("Dieser Gastlink ist bereits abgelaufen. Bitte einen neuen Link erstellen oder den alten ersetzen."),
          );
        if (
          input.expires <= now ||
          input.expires > now + maxGuestDays * 86400000
        )
          fail(
            uiText("Bitte einen zukünftigen Ablauf innerhalb der nächsten {0} Tage wählen.", maxGuestDays),
            422,
          );
        if (Number(row.expires) === input.expires) return row;
        const updated = (
          await c.query(
            "UPDATE invites SET expires=$1,revision=revision+1 WHERE id=$2 AND board_id=$3 RETURNING id,label,role,created,expires,revision,sealed_token,created_by_name",
            [input.expires, row.id, req.params.id],
          )
        ).rows[0];
        await recordAudit(c, {
          action: "guest.expiry",
          guest: await guestHistory(c, req.params.id, row, updated),
          actor,
          target: { id: row.id, name: row.label },
          fields: ["expires"],
        });
        return updated;
      },
      authorize,
    );
    await recheck();
    await broadcast(req.params.id, { type: "invites" }, "owner");
    res.setHeader("Cache-Control", "no-store");
    res.json(meta(result));
  }
  app.patch("/api/boards/:id/invites/:invite/expiry", needUser, (req, res) =>
    updateExpiry(req, res),
  );
  async function updateAccess(req, res, authorize = owner) {
    const input = accessInput.parse(req.body);
    const result = await write(
      req,
      async (c, actor) => {
        const row = (
          await c.query(
            "SELECT id,label,role,created,expires,revision,sealed_token,created_by_name FROM invites WHERE id=$1 AND board_id=$2",
            [req.params.invite, req.params.id],
          )
        ).rows[0];
        if (!row) fail(uiText("Gastlink nicht gefunden."), 404);
        if (row.revision !== input.revision)
          fail(
            uiText("Dieser Gastlink wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
          );
        if (Number(row.expires) <= Date.now())
          fail(
            uiText("Dieser Gastlink ist bereits abgelaufen. Bitte einen neuen Link erstellen oder den alten ersetzen."),
          );
        if (row.role === input.role) return row;
        const updated = (
          await c.query(
            "UPDATE invites SET role=$1,revision=revision+1 WHERE id=$2 AND board_id=$3 RETURNING id,label,role,created,expires,revision,sealed_token,created_by_name",
            [input.role, row.id, req.params.id],
          )
        ).rows[0];
        await recordAudit(c, {
          action: "guest.access",
          guest: await guestHistory(c, req.params.id, row, updated),
          actor,
          target: { id: row.id, name: row.label },
          fields: ["guestAccess"],
        });
        return updated;
      },
      authorize,
    );
    await recheck();
    await broadcast(req.params.id, { type: "invites" }, "owner");
    res.setHeader("Cache-Control", "no-store");
    res.json(meta(result));
  }
  app.patch("/api/boards/:id/invites/:invite/access", needUser, (req, res) =>
    updateAccess(req, res),
  );
  async function updateName(req, res, authorize = owner) {
    const input = nameInput.parse(req.body);
    const result = await write(
      req,
      async (c, actor) => {
        const row = (
          await c.query(
            "SELECT id,label,role,created,expires,revision,sealed_token,created_by_name FROM invites WHERE id=$1 AND board_id=$2",
            [req.params.invite, req.params.id],
          )
        ).rows[0];
        if (!row) fail(uiText("Gastlink nicht gefunden."), 404);
        if (row.revision !== input.revision)
          fail(
            uiText("Dieser Gastlink wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
          );
        if (row.label === input.label) return row;
        const updated = (
          await c.query(
            "UPDATE invites SET label=$1,revision=revision+1 WHERE id=$2 AND board_id=$3 RETURNING id,label,role,created,expires,revision,sealed_token,created_by_name",
            [input.label, row.id, req.params.id],
          )
        ).rows[0];
        await recordAudit(c, {
          action: "guest.renamed",
          guest: await guestHistory(c, req.params.id, row, updated),
          actor,
          target: { id: row.id, name: updated.label },
          fields: ["name"],
        });
        return updated;
      },
      authorize,
    );
    await broadcast(req.params.id, { type: "invites" }, "owner");
    res.setHeader("Cache-Control", "no-store");
    res.json(meta(result));
  }
  app.patch("/api/boards/:id/invites/:invite/name", needUser, (req, res) =>
    updateName(req, res),
  );
  async function revokeLink(req, res, authorize = owner) {
    const input = revoke.parse(req.body);
    await write(
      req,
      async (c, actor) => {
        const row = (
          await c.query(
            "SELECT id,label,role,expires,revision FROM invites WHERE id=$1 AND board_id=$2",
            [req.params.invite, req.params.id],
          )
        ).rows[0];
        if (!row) return;
        if (row.revision !== input.revision)
          fail(
            uiText("Dieser Gastlink wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
          );
        await c.query("DELETE FROM invites WHERE id=$1 AND board_id=$2", [
          req.params.invite,
          req.params.id,
        ]);
        await recordAudit(c, {
          action: "guest.revoked",
          guest: await guestHistory(c, req.params.id, row, undefined),
          actor,
          target: { id: row.id, name: row.label },
          fields: [],
        });
      },
      authorize,
    );
    await recheck();
    await broadcast(req.params.id, { type: "invites" }, "owner");
    res.json({ ok: true });
  }
  async function revokeExpired(req, res, authorize = owner) {
    const parsed = z
      .object({
        entries: z
          .array(
            z
              .object({
                id: z.string().min(1).max(100),
                boardId: z.string().min(1).max(100),
                revision: z.number().int().nonnegative(),
              })
              .strict(),
          )
          .min(1)
          .max(50),
      })
      .strict()
      .safeParse(req.body);
    if (
      !parsed.success ||
      new Set(parsed.data.entries.map((row) => row.id)).size !==
        parsed.data.entries.length
    )
      return res.status(400).json({
        error:
          uiText("Bitte 1–50 verschiedene abgelaufene Gastlinks mit aktuellem Stand auswählen."),
      });
    const entries = parsed.data.entries;
    const boardIds = [...new Set(entries.map((row) => row.boardId))].sort();
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
      const actor = await authorize(c, req);
      if (
        req.params.id &&
        entries.some((entry) => entry.boardId !== req.params.id)
      )
        fail(
          uiText("Es können nur abgelaufene Gastlinks dieses Boards aufgeräumt werden."),
          403,
        );
      for (const boardId of boardIds)
        await c.query("SELECT id FROM boards WHERE id=$1 FOR UPDATE", [
          boardId,
        ]);
      const now = Date.now(),
        rows = [];
      for (const entry of entries) {
        const row = (
          await c.query(
            "SELECT id,label,role,expires,revision FROM invites WHERE id=$1 AND board_id=$2",
            [entry.id, entry.boardId],
          )
        ).rows[0];
        if (
          !row ||
          row.revision !== entry.revision ||
          Number(row.expires) > now
        )
          fail(
            uiText("Mindestens ein Gastlink wurde inzwischen geändert, entfernt oder ist noch aktiv. Es wurde nichts widerrufen. Bitte die Liste aktualisieren und neu auswählen."),
          );
        rows.push({ ...row, boardId: entry.boardId });
      }
      for (const row of rows) {
        await c.query("DELETE FROM invites WHERE id=$1 AND board_id=$2", [
          row.id,
          row.boardId,
        ]);
        await recordAudit(c, {
          action: "guest.revoked",
          guest: await guestHistory(c, row.boardId, row, undefined),
          actor,
          target: { id: row.id, name: row.label },
          fields: [],
        });
      }
      await c.query("COMMIT");
    } catch (reason) {
      await c.query("ROLLBACK");
      throw reason;
    } finally {
      c.release();
    }
    await recheck();
    for (const boardId of boardIds)
      await broadcast(boardId, { type: "invites" }, "owner");
    res.setHeader("Cache-Control", "no-store");
    res.json({ revoked: entries.length });
  }
  app.post("/api/boards/:id/invites/revoke-expired", needUser, (req, res) =>
    revokeExpired(req, res),
  );
  app.delete("/api/boards/:id/invites/:invite", needUser, (req, res) =>
    revokeLink(req, res),
  );
  registerAdminInvites(app, {
    db,
    needUser,
    identity,
    revokeLink,
    updateExpiry,
    updateAccess,
    updateName,
    readLink,
    revokeExpired,
  });
  app.use(
    ["/api/boards/:id/invites", "/api/admin/boards/:id/invites"],
    (err, req, res, next) => {
      if (err.status === 410)
        return res.status(410).json({ error: err.message });
      if (err instanceof z.ZodError)
        return res.status(400).json({
          error:
            uiText("Bitte Name (1–100 Zeichen), Zugriff, Gültigkeit und aktuellen Stand des Gastlinks prüfen."),
        });
      next(err);
    },
  );
}
