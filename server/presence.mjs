import { uiText } from "../shared/i18n.mjs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { handInput, nextHand, completeHandInput } from "../shared/hands.mjs";
import { completeHand } from "./hand-moderation.mjs";
import { sharedViewSchema, visibleSharedView } from "../shared/workshop.mjs";
import {
  reactionInput,
  nextReaction,
  visibleReaction,
} from "../shared/reactions.mjs";

export const presenceInput = z
  .object({
    type: z.literal("presence"),
    cursor: z
      .object({
        x: z.number().min(-1000000).max(1000000),
        y: z.number().min(-1000000).max(1000000),
      })
      .strict()
      .nullable(),
    selection: z.array(z.string().min(1).max(120)).max(20),
    view: sharedViewSchema.nullable().optional(),
  })
  .strict();
const liveInput = z.union([
  presenceInput,
  reactionInput,
  handInput,
  completeHandInput,
  z.object({ type: z.literal("invite-view") }).strict(),
]);
const colors = [
  "#246bce",
  "#a43ca0",
  "#b55013",
  "#14806b",
  "#7952bf",
  "#b73555",
];

/** Ephemeral, board-scoped state; every snapshot rechecks both senders and recipients. */
export function presenceHub(wss, authorize, transport) {
  const rooms = new Map();
  let stopped = false;
  async function moderateHand(ws, input) {
    if (ws.handModerationPending) return;
    ws.handModerationPending = true;
    try {
      const result = await completeHand(
        wss.clients,
        ws,
        input,
        authorize,
        () => stopped,
      );
      if (stopped || ws.readyState !== 1) return;
      transport.send(
        ws,
        JSON.stringify({
          type: "hand-completed",
          requestId: input.requestId,
          status: result.status,
        }),
      );
      if (result.target) {
        transport.send(
          result.target,
          JSON.stringify({
            type: "hand-lowered",
            handId: input.handId,
            by: ws.req.user?.name || ws.req.guestName || uiText("Die Moderation"),
          }),
        );
        schedule(ws.boardId);
      }
    } catch {
      if (!stopped && ws.readyState === 1)
        transport.send(
          ws,
          JSON.stringify({
            type: "hand-completed",
            requestId: input.requestId,
            status: "error",
          }),
        );
    } finally {
      ws.handModerationPending = false;
    }
  }
  function schedule(id) {
    if (stopped) return;
    const room = rooms.get(id) || { dirty: false, running: false, timer: null };
    rooms.set(id, room);
    room.dirty = true;
    if (room.running || room.timer) return;
    room.timer = setTimeout(() => publish(id, room), 100);
  }
  async function publish(id, room) {
    room.timer = null;
    room.running = true;
    room.dirty = false;
    const candidates = [...wss.clients].filter(
      (ws) => ws.boardId === id && ws.readyState === 1 && ws.presence,
    );
    // Authorizations run concurrently (and are cached per socket by the caller).
    const checked = await Promise.all(
      candidates.map((ws) =>
        Promise.resolve()
          .then(() => authorize(ws))
          .then(
            (access) => ({ ws, access }),
            () => ({ ws, failed: true }),
          ),
      ),
    );
    const peers = [];
    for (const { ws, access, failed } of checked) {
      try {
        if (failed) throw Error("authorization failed");
        if (stopped || ws.readyState !== 1) continue;
        if (!access) {
          transport.close(ws, 1008);
          continue;
        }
        ws.presence.role = access.role;
        ws.presenceProtected = !!access.privacyProtected;
        ws.presence.canShare =
          access.capabilities?.workshop ??
          ["owner", "editor"].includes(access.role);
        ws.presence.name =
          ws.req.user?.name ||
          ws.req.guestName ||
          uiText("Gast {0}", ws.presence.id.slice(0, 4));
        peers.push(ws);
      } catch {
        transport.close(ws, 1011);
      }
    }
    const now = Date.now();
    const members = peers
      .filter((ws) => ws.readyState === 1)
      .map((ws) => {
        const view = ws.presenceProtected
          ? null
          : visibleSharedView(
              { ...ws.presence, updatedAt: ws.presenceAt },
              now,
            );
        if (ws.invitePending) {
          if (view && now - (ws.invitedAt || 0) >= 15000) {
            ws.invitation = { id: randomUUID(), expires: now + 30000 };
            ws.invitedAt = now;
          }
          ws.invitePending = false;
        }
        if (!view) ws.invitation = null;
        const { canShare, ...publicPresence } = ws.presence;
        return {
          ...publicPresence,
          cursor:
            !ws.presenceProtected && now - ws.presenceAt < 10000
              ? ws.presence.cursor
              : null,
          selection:
            !ws.presenceProtected && now - ws.presenceAt < 10000
              ? ws.presence.selection
              : [],
          view,
          reaction: visibleReaction(ws.reaction, now),
          hand: ws.hand,
          invitation:
            view && ws.invitation?.expires > now ? ws.invitation : null,
        };
      });
    const payload = JSON.stringify({
      type: "presence",
      serverNow: now,
      members,
      count: members.length,
    });
    if (!stopped) for (const ws of peers) transport.send(ws, payload);
    room.running = false;
    if (room.dirty) schedule(id);
    else if (!members.length) rooms.delete(id);
  }
  function connect(ws) {
    const id = randomUUID();
    const color = colors[parseInt(id.slice(0, 8), 16) % colors.length];
    ws.presence = {
      id,
      name: ws.req.user?.name || ws.req.guestName || uiText("Gast {0}", id.slice(0, 4)),
      color,
      role: ws.req.access.role,
      cursor: null,
      selection: [],
      view: null,
    };
    ws.presenceAt = 0;
    ws.reaction = null;
    ws.hand = null;
    ws.presenceWindow = Date.now();
    ws.presenceMessages = 0;
    ws.lastPong = Date.now();
    transport.send(ws, JSON.stringify({ type: "welcome", id }));
    ws.on("pong", () => {
      ws.lastPong = Date.now();
    });
    ws.on("message", (raw, binary) => {
      if (stopped || ws.readyState !== 1) return;
      const now = Date.now();
      if (now - ws.presenceWindow >= 1000) {
        ws.presenceWindow = now;
        ws.presenceMessages = 0;
      }
      if (++ws.presenceMessages > 30 || binary) {
        transport.close(ws, 1008);
        return;
      }
      let input;
      try {
        input = liveInput.parse(JSON.parse(raw.toString()));
      } catch {
        transport.close(ws, 1008);
        return;
      }
      if (input.type === "complete-hand") {
        void moderateHand(ws, input);
        return;
      }
      if (input.type === "invite-view") ws.invitePending = true;
      else if (input.type === "reaction") {
        const next = nextReaction(ws.reaction, input.kind, now, randomUUID());
        if (next === ws.reaction) return;
        ws.reaction = next;
      } else if (input.type === "hand") {
        const next = nextHand(ws.hand, input.raised, now, randomUUID());
        ws.hand = next;
      } else {
        ws.presence.cursor = input.cursor;
        ws.presence.selection = [...new Set(input.selection)];
        ws.presence.view = input.view || null;
        ws.presenceAt = now;
      }
      schedule(ws.boardId);
    });
    ws.on("close", () => schedule(ws.boardId));
    schedule(ws.boardId);
  }
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (Date.now() - ws.lastPong > 30000) {
        ws.terminate();
        continue;
      }
      if (ws.readyState === 1) ws.ping();
      schedule(ws.boardId);
    }
  }, 5000);
  heartbeat.unref();
  return {
    connect,
    stop() {
      stopped = true;
      clearInterval(heartbeat);
      for (const room of rooms.values()) clearTimeout(room.timer);
      rooms.clear();
    },
  };
}
