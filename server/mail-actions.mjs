import { uiText } from "../shared/i18n.mjs";
import { z } from "zod";
import { recordAudit } from "./audit.mjs";
const address = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((s) => s.toLowerCase());
export function registerMailActions(
  app,
  {
    db,
    needUser,
    identity,
    mail,
    queue,
    origin,
    token,
    hash,
    passwordHash,
    recheck,
    mailLimit,
    authLimit,
  },
) {
  const jobs = new Set();
  let stopped = false;
  const generic = {
    ok: true,
    message:
      uiText("Falls ein aktives Konto zu dieser Adresse besteht und Mailversand eingerichtet ist, erhältst du einen Link."),
  };
  app.post("/api/password-reset/request", mailLimit, async (req, res) => {
    const { email } = z.object({ email: address }).strict().parse(req.body);
    res.json(generic);
    if (stopped || jobs.size >= 20) return;
    const job = (async () => {
      const user = (
        await db.query(
          "SELECT id,revision FROM users WHERE email=$1 AND disabled=false",
          [email],
        )
      ).rows[0];
      if (!user || !(await mail.read()).smtp.enabled) return;
      const secret = token(),
        digest = hash(secret);
      await db.query("DELETE FROM password_resets WHERE expires<$1", [
        Date.now(),
      ]);
      const c = await db.connect(),
        expires = Date.now() + 30 * 60000;
      try {
        await c.query("BEGIN");
        await c.query(
          "INSERT INTO password_resets (token,user_id,user_revision,expires) VALUES ($1,$2,$3,$4)",
          [digest, user.id, user.revision, expires],
        );
        await queue.enqueue(c, {
          kind: "reset",
          recipient: email,
          actor: uiText("Passwort-Hilfe"),
          subject: uiText("WiBo · Passwort zurücksetzen"),
          text: uiText("Du hast einen Link zum Zurücksetzen deines Passworts angefordert. Er ist 30 Minuten ab Anforderung gültig und nur einmal verwendbar.\n\n{0}/#reset={1}\n\nFalls du das nicht warst, kannst du diese Nachricht ignorieren.", origin, secret),
          metadata: {
            userId: user.id,
            revision: user.revision,
            tokenHash: digest,
          },
          expires,
        });
        await c.query("COMMIT");
        queue.wake();
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    })()
      .catch(() => {})
      .finally(() => jobs.delete(job));
    jobs.add(job);
  });
  app.post("/api/password-reset/complete", authLimit, async (req, res) => {
    const input = z
        .object({
          token: z.string().regex(/^[a-f0-9]{64}$/),
          password: z.string().min(12).max(128),
        })
        .strict()
        .parse(req.body),
      c = await db.connect();
    const invalid = () => {
      throw Object.assign(
        new Error(
          uiText("Dieser Link ist ungültig oder abgelaufen. Bitte einen neuen anfordern."),
        ),
        { status: 422 },
      );
    };
    try {
      await c.query("BEGIN");
      const reset = (
        await c.query("SELECT * FROM password_resets WHERE token=$1", [
          hash(input.token),
        ])
      ).rows[0];
      if (!reset || Number(reset.expires) <= Date.now()) invalid();
      const user = (
        await c.query("SELECT * FROM users WHERE id=$1 FOR UPDATE", [
          reset.user_id,
        ])
      ).rows[0];
      if (!user || user.disabled || user.revision !== reset.user_revision)
        invalid();
      if (
        !(
          await c.query("SELECT token FROM password_resets WHERE token=$1", [
            hash(input.token),
          ])
        ).rows.length
      )
        invalid();
      await c.query(
        "UPDATE users SET password=$1,revision=revision+1 WHERE id=$2",
        [await passwordHash(input.password), user.id],
      );
      await c.query("DELETE FROM sessions WHERE user_id=$1", [user.id]);
      await c.query("DELETE FROM password_resets WHERE user_id=$1", [user.id]);
      await recordAudit(c, {
        action: "password.reset",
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
    await recheck();
    res.json({ ok: true });
  });
  app.post("/api/boards/:id/mail", needUser, mailLimit, async (req, res) => {
    const input = z
        .object({ to: address, token: z.string().regex(/^[a-f0-9]{64}$/) })
        .strict()
        .parse(req.body),
      user = await identity(req);
    const row =
      user &&
      (
        await db.query(
          "SELECT b.title FROM boards b JOIN members m ON m.team_id=b.team_id WHERE b.id=$1 AND m.user_id=$2 AND m.role='owner'",
          [req.params.id, user.id],
        )
      ).rows[0];
    if (!row)
      return res.status(403).json({
        error: uiText("Nur Boardbesitzer dürfen Gastlinks per Mail versenden."),
      });
    const invite = (
      await db.query(
        "SELECT role,expires FROM invites WHERE token=$1 AND board_id=$2 AND expires>$3",
        [hash(input.token), req.params.id, Date.now()],
      )
    ).rows[0];
    if (!invite)
      return res.status(422).json({
        error: uiText("Der Gastlink ist nicht mehr gültig. Bitte neu erstellen."),
      });
    if (!(await mail.read()).smtp.enabled)
      return res
        .status(422)
        .json({ error: uiText("Mailversand ist noch nicht eingerichtet.") });
    const c = await db.connect();
    let queued;
    try {
      await c.query("BEGIN");
      queued = await queue.enqueue(c, {
        kind: "board",
        recipient: input.to,
        actor: user.name,
        subject: uiText("Einladung: {0}", row.title),
        text: uiText("{0} lädt dich zum Board „{1}“ ein.\n\n{2}/?board={3}#guest={4}\n\nRechte: {5}. Gültig bis {6}.\nWer diesen Link erhält, kann diese Freigabe nutzen. Bitte nicht ungewollt weitergeben.", user.name, row.title, origin, encodeURIComponent(req.params.id), input.token, invite.role === "editor" ? uiText("Bearbeiten") : uiText("Ansehen"), new Date(Number(invite.expires)).toISOString()),
        metadata: {
          actorId: user.id,
          boardId: req.params.id,
          tokenHash: hash(input.token),
        },
        expires: Number(invite.expires),
      });
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    queue.wake();
    res.status(202).json({ ok: true, queued: true, id: queued.id });
  });
  return {
    async close() {
      stopped = true;
      await Promise.allSettled([...jobs]);
    },
  };
}
