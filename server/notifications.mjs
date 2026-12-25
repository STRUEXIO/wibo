import { uiText, uiLocale } from "../shared/i18n.mjs";
import { protectedBoard } from "./privacy.mjs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { effectiveBoardRole } from "../shared/permissions.mjs";

const defaults = { mentions: true, replies: true, email: false };
const preferenceSchema = z
  .object({ mentions: z.boolean(), replies: z.boolean(), email: z.boolean() })
  .strict();
const fail = (message, status = 403) => {
  throw Object.assign(new Error(message), { status });
};
const lifetime = 90 * 86400000;

export async function notificationRecipient(c, boardId, userId) {
  const row = (
    await c.query(
      "SELECT b.privacy,u.id,u.name,u.email,u.disabled,m.role AS team_role,p.role AS override_role FROM boards b JOIN members m ON m.team_id=b.team_id JOIN users u ON u.id=m.user_id LEFT JOIN board_permissions p ON p.board_id=b.id AND p.user_id=u.id WHERE b.id=$1 AND u.id=$2",
      [boardId, userId],
    )
  ).rows[0];
  return row &&
    !row.disabled &&
    !protectedBoard(row) &&
    effectiveBoardRole(row.team_role, row.override_role)
    ? row
    : null;
}
async function preferences(c, userId) {
  return {
    ...defaults,
    ...(
      await c.query(
        "SELECT mentions,replies,email FROM notification_preferences WHERE user_id=$1",
        [userId],
      )
    ).rows[0],
  };
}
export async function notificationMailAllowed(db, meta, recipient) {
  const n = (
    await db.query("SELECT * FROM notifications WHERE id=$1 AND user_id=$2", [
      meta.notificationId,
      meta.userId,
    ])
  ).rows[0];
  if (!n || Number(n.read_at) > 0 || Number(n.created) < Date.now() - lifetime)
    return false;
  const user = await notificationRecipient(db, n.board_id, n.user_id);
  const pref = await preferences(db, n.user_id);
  if (
    !user ||
    user.email !== recipient ||
    !pref.email ||
    !pref[n.kind === "mention" ? "mentions" : "replies"]
  )
    return false;
  const state = (
    await db.query("SELECT state FROM board_comments WHERE board_id=$1", [
      n.board_id,
    ])
  ).rows[0]?.state;
  const message = state?.threads
    .find((t) => t.id === n.thread_id)
    ?.messages.find((m) => m.id === n.message_id);
  if (!message) return false;
  if (n.kind === "mention")
    return message.mentions?.includes(n.user_id) === true;
  return (
    (
      await db.query(
        "SELECT enabled FROM comment_subscriptions WHERE board_id=$1 AND thread_id=$2 AND user_id=$3",
        [n.board_id, n.thread_id, n.user_id],
      )
    ).rows[0]?.enabled === true
  );
}

export function createNotifications({ db, queue, origin }) {
  async function record(c, { boardId, actor, before, after, command }) {
    if (before.revision === after.revision || command.action === "resolve")
      return;
    const threadId =
      command.action === "create" ? command.id : command.threadId;
    const messageId =
      command.action === "edit" ? command.messageId : command.id;
    const message = after.threads
      .find((t) => t.id === threadId)
      ?.messages.find((m) => m.id === messageId);
    if (!message) return;
    const previous = before.threads
      .find((t) => t.id === threadId)
      ?.messages.find((m) => m.id === messageId);
    const newMentions = (message.mentions || []).filter(
      (id) => !previous?.mentions?.includes(id),
    );
    // Validate explicit recipients under the same account/board locks as the comment.
    if (newMentions.length && !actor)
      fail(uiText("Zum Erwähnen bitte mit einem Konto anmelden."));
    for (const id of newMentions)
      if (!(await notificationRecipient(c, boardId, id)))
        fail(
          uiText("Eine erwähnte Person hat keinen Zugriff mehr. Bitte die Auswahl prüfen."),
          409,
        );
    if (
      actor &&
      command.action !== "edit" &&
      (await notificationRecipient(c, boardId, actor.id))
    )
      await c.query(
        "INSERT INTO comment_subscriptions (board_id,thread_id,user_id,enabled) VALUES ($1,$2,$3,true) ON CONFLICT DO NOTHING",
        [boardId, threadId, actor.id],
      );
    const targets = new Map(),
      followers = new Set();
    if (command.action === "reply") {
      const subscribers = (
        await c.query(
          "SELECT user_id FROM comment_subscriptions WHERE board_id=$1 AND thread_id=$2 AND enabled=true",
          [boardId, threadId],
        )
      ).rows;
      for (const row of subscribers) {
        targets.set(row.user_id, "reply");
        followers.add(row.user_id);
      }
    }
    for (const id of newMentions) targets.set(id, "mention");
    for (const [userId, kind] of targets) {
      if (userId === actor?.id) continue;
      const user = await notificationRecipient(c, boardId, userId);
      if (!user) continue;
      const pref = await preferences(c, userId);
      const deliveryKind =
        kind === "mention" && !pref.mentions && followers.has(userId)
          ? "reply"
          : kind;
      if (!pref[deliveryKind === "mention" ? "mentions" : "replies"]) continue;
      const n = (
        await c.query(
          "INSERT INTO notifications (id,user_id,board_id,thread_id,message_id,kind,created) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (user_id,board_id,message_id) DO NOTHING RETURNING id",
          [
            randomUUID(),
            userId,
            boardId,
            threadId,
            messageId,
            deliveryKind,
            Date.now(),
          ],
        )
      ).rows[0];
      if (n && pref.email) {
        try {
          await queue.enqueue(c, {
            kind: "comment",
            recipient: user.email,
            actor: actor?.name || uiText("Gast"),
            subject: uiText("Neue Benachrichtigung in WiBo"),
            text: uiText("In WiBo wartet eine neue Erwähnung oder Antwort auf dich.\n\n{0}/?board={1}&thread={2}\n\nDeine Benachrichtigungen und Mail-Einstellungen findest du über die Glocke.", origin, encodeURIComponent(boardId), encodeURIComponent(threadId)),
            metadata: { userId, notificationId: n.id },
            expires: Date.now() + 86400000,
          });
        } catch (error) {
          if (error.status !== 422) throw error;
        } // A full outbox must not discard a comment.
      }
    }
    await c.query("DELETE FROM notifications WHERE created<$1", [
      Date.now() - lifetime,
    ]);
  }
  function register(app, { needUser, boardAccess }) {
    app.get(
      "/api/boards/:id/mention-candidates",
      needUser,
      boardAccess,
      async (req, res) => {
        if (!req.access.capabilities.comments) return res.sendStatus(403);
        const q = z
          .string()
          .max(100)
          .parse(req.query.q || "")
          .toLocaleLowerCase(uiLocale());
        const selected = z
          .array(z.string().max(100))
          .max(20)
          .parse(
            String(req.query.selected || "")
              .split(",")
              .filter(Boolean),
          );
        const rows = (
          await db.query(
            "SELECT u.id,u.name,u.disabled,m.role AS team_role,p.role AS override_role FROM members m JOIN users u ON u.id=m.user_id LEFT JOIN board_permissions p ON p.board_id=$1 AND p.user_id=u.id WHERE m.team_id=$2 ORDER BY u.name,u.id",
            [req.params.id, req.access.board.team_id],
          )
        ).rows;
        res.setHeader("Cache-Control", "no-store");
        res.json(
          rows
            .filter(
              (u) =>
                !u.disabled &&
                u.id !== req.user.id &&
                effectiveBoardRole(u.team_role, u.override_role) &&
                (selected.includes(u.id) ||
                  u.name.toLocaleLowerCase(uiLocale()).includes(q)),
            )
            .sort(
              (a, b) =>
                Number(selected.includes(b.id)) -
                Number(selected.includes(a.id)),
            )
            .slice(0, 50)
            .map((u) => ({ id: u.id, name: u.name })),
        );
      },
    );
    app.get("/api/account/notifications", needUser, async (req, res) => {
      const rows = (
        await db.query(
          "SELECT n.*,b.title,b.privacy FROM notifications n JOIN boards b ON b.id=n.board_id JOIN members m ON m.team_id=b.team_id AND m.user_id=n.user_id LEFT JOIN board_permissions p ON p.board_id=n.board_id AND p.user_id=n.user_id WHERE n.user_id=$1 AND n.created>=$2 AND (m.role='owner' OR COALESCE(p.role,m.role)<>'none') ORDER BY n.created DESC,n.id DESC LIMIT 100",
          [req.user.id, Date.now() - lifetime],
        )
      ).rows;
      const states = new Map(),
        items = [];
      for (const n of rows) {
        if (protectedBoard(n)) continue;
        if (!states.has(n.board_id))
          states.set(
            n.board_id,
            (
              await db.query(
                "SELECT state FROM board_comments WHERE board_id=$1",
                [n.board_id],
              )
            ).rows[0]?.state,
          );
        const message = states
          .get(n.board_id)
          ?.threads.find((t) => t.id === n.thread_id)
          ?.messages.find((m) => m.id === n.message_id);
        if (message)
          items.push({
            id: n.id,
            boardId: n.board_id,
            threadId: n.thread_id,
            kind: n.kind,
            title: n.title,
            body: message.body,
            author: message.author,
            created: Number(n.created),
            read: Number(n.read_at) > 0,
          });
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ items, preferences: await preferences(db, req.user.id) });
    });
    app.patch("/api/account/notifications", needUser, async (req, res) => {
      const input = z
        .object({ ids: z.array(z.uuid()).max(100), read: z.boolean() })
        .strict()
        .parse(req.body);
      for (const id of new Set(input.ids))
        await db.query(
          "UPDATE notifications SET read_at=$1 WHERE id=$2 AND user_id=$3",
          [input.read ? Date.now() : 0, id, req.user.id],
        );
      res.json({ ok: true });
    });
    app.put(
      "/api/account/notification-preferences",
      needUser,
      async (req, res) => {
        const p = preferenceSchema.parse(req.body);
        await db.query(
          "INSERT INTO notification_preferences (user_id,mentions,replies,email) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id) DO UPDATE SET mentions=EXCLUDED.mentions,replies=EXCLUDED.replies,email=EXCLUDED.email",
          [req.user.id, p.mentions, p.replies, p.email],
        );
        res.json(p);
      },
    );
    async function subscription(req, c) {
      const { boardId, threadId } = req.params;
      if (!(await notificationRecipient(c, boardId, req.user.id)))
        fail(uiText("Kein Zugriff auf diese Diskussion."));
      const state = (
        await c.query("SELECT state FROM board_comments WHERE board_id=$1", [
          boardId,
        ])
      ).rows[0]?.state;
      if (!state?.threads.some((t) => t.id === threadId))
        fail(uiText("Diskussion nicht gefunden."), 404);
    }
    app.get(
      "/api/account/discussions/:boardId/:threadId",
      needUser,
      async (req, res) => {
        await subscription(req, db);
        const row = (
          await db.query(
            "SELECT enabled FROM comment_subscriptions WHERE board_id=$1 AND thread_id=$2 AND user_id=$3",
            [req.params.boardId, req.params.threadId, req.user.id],
          )
        ).rows[0];
        res.setHeader("Cache-Control", "no-store");
        res.json({ enabled: row?.enabled === true });
      },
    );
    app.put(
      "/api/account/discussions/:boardId/:threadId",
      needUser,
      async (req, res) => {
        const { enabled } = z
          .object({ enabled: z.boolean() })
          .strict()
          .parse(req.body);
        const c = await db.connect();
        try {
          await c.query("BEGIN");
          await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
          await subscription(req, c);
          await c.query(
            "INSERT INTO comment_subscriptions (board_id,thread_id,user_id,enabled) VALUES ($1,$2,$3,$4) ON CONFLICT (board_id,thread_id,user_id) DO UPDATE SET enabled=EXCLUDED.enabled",
            [req.params.boardId, req.params.threadId, req.user.id, enabled],
          );
          await c.query("COMMIT");
        } catch (error) {
          await c.query("ROLLBACK");
          throw error;
        } finally {
          c.release();
        }
        res.json({ enabled });
      },
    );
  }
  return { record, register };
}
