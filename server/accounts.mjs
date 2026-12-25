import { uiText } from "../shared/i18n.mjs";
import { z } from "zod";
import { keepActiveOwners } from "./team-members.mjs";
import { recordAudit } from "./audit.mjs";
const name = z.string().trim().min(1).max(120);
const revision = z.number().int().nonnegative();
const accountUpdate = z
  .object({
    name,
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((v) => v.toLowerCase()),
    admin: z.boolean(),
    disabled: z.boolean(),
    revision,
  })
  .strict();
const profileUpdate = z.object({ name, revision }).strict();
const passwordUpdate = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(12).max(128),
  })
  .strict();
function fail(message, status, conflictId) {
  throw Object.assign(new Error(message), { status, conflictId });
}

export function registerAccounts(
  app,
  {
    db,
    needUser,
    identity,
    safe,
    verify,
    passwordHash,
    recheck,
    authLimit,
    clearSessionCookie,
  },
) {
  app.get("/api/account", needUser, (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(safe(req.user));
  });
  app.put("/api/account", needUser, async (req, res) => {
    const input = profileUpdate.parse(req.body),
      c = await db.connect();
    let result;
    try {
      await c.query("BEGIN");
      const user = (
        await c.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [
          req.user.id,
        ])
      ).rows[0];
      if (!(await identity(req))) fail(uiText("Bitte erneut anmelden."), 401);
      if (user.revision !== input.revision)
        fail(
          uiText("Dein Konto wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
          409,
          user.id,
        );
      result = (
        await c.query(
          "UPDATE users SET name=$1,revision=revision+1 WHERE id=$2 RETURNING *",
          [input.name, user.id],
        )
      ).rows[0];
      if (user.name !== input.name)
        await recordAudit(c, {
          action: "profile.updated",
          actor: user,
          target: { id: user.id, name: input.name },
          fields: ["name"],
        });
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    res.json(safe(result));
  });
  app.post("/api/account/password", needUser, authLimit, async (req, res) => {
    const input = passwordUpdate.parse(req.body),
      c = await db.connect();
    try {
      await c.query("BEGIN");
      const user = (
        await c.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [
          req.user.id,
        ])
      ).rows[0];
      if (!(await identity(req))) fail(uiText("Bitte erneut anmelden."), 401);
      if (!(await verify(input.currentPassword, user.password)))
        fail(uiText("Das aktuelle Passwort stimmt nicht."), 422);
      if (input.newPassword === input.currentPassword)
        fail(uiText("Bitte ein anderes neues Passwort wählen."), 422);
      await c.query(
        "UPDATE users SET password=$1,revision=revision+1 WHERE id=$2",
        [await passwordHash(input.newPassword), user.id],
      );
      await c.query("DELETE FROM sessions WHERE user_id=$1", [user.id]);
      await recordAudit(c, {
        action: "password.changed",
        actor: user,
        target: user,
        fields: ["password"],
      });
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    clearSessionCookie(res);
    await recheck();
    res.json({ ok: true });
  });
  app.put("/api/users/:user", needUser, async (req, res) => {
    if (!req.user.admin)
      return res
        .status(403)
        .json({ error: uiText("Nur die Administration darf Konten bearbeiten.") });
    const input = accountUpdate.parse(req.body),
      c = await db.connect();
    let result,
      sessionsEnded = false;
    try {
      await c.query("BEGIN");
      // Serializes privilege/state changes; profile/password writes only lock their user row.
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
      const actor = await identity(req);
      if (!actor?.admin)
        fail(
          uiText("Administrationszugriff nicht mehr verfügbar. Bitte erneut anmelden."),
          403,
        );
      const user = (
        await c.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [
          req.params.user,
        ])
      ).rows[0];
      if (!user) fail(uiText("Konto nicht gefunden."), 404);
      if (user.revision !== input.revision)
        fail(
          uiText("Das Konto wurde inzwischen geändert. Bitte den aktuellen Stand laden."),
          409,
          user.id,
        );
      if (user.id === actor.id && input.disabled)
        fail(uiText("Das eigene Konto kann hier nicht deaktiviert werden."), 422);
      if (!user.disabled && input.disabled) await keepActiveOwners(c, user.id);
      if (user.admin && !user.disabled && (!input.admin || input.disabled)) {
        const admins = (
          await c.query(
            "SELECT id FROM users WHERE admin=true AND disabled=false",
          )
        ).rows;
        if (admins.length <= 1)
          fail(
            uiText("Mindestens ein aktives Administratorkonto muss erhalten bleiben."),
            422,
          );
      }
      result = (
        await c.query(
          "UPDATE users SET name=$1,email=$2,admin=$3,disabled=$4,revision=revision+1 WHERE id=$5 RETURNING *",
          [input.name, input.email, input.admin, input.disabled, user.id],
        )
      ).rows[0];
      sessionsEnded =
        input.disabled ||
        input.email !== user.email ||
        input.admin !== user.admin;
      if (sessionsEnded)
        await c.query("DELETE FROM sessions WHERE user_id=$1", [user.id]);
      const fields = ["name", "email", "admin", "disabled"].filter(
        (key) => input[key] !== user[key],
      );
      if (fields.length)
        await recordAudit(c, {
          action: "user.updated",
          actor,
          target: result,
          fields,
        });
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    if (sessionsEnded) await recheck();
    res.json({ user: safe(result), sessionsEnded });
  });
}
