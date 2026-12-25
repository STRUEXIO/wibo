import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  changeComments,
  emptyComments,
  commentCommand,
} from "../shared/comments.mjs";
import { commentPins } from "../src/comment-pins.ts";
import { newItem } from "../src/model.ts";
const object = {
  ...newItem("rectangle", 40, 80),
  id: "object",
  width: 200,
  height: 100,
  lock: "all",
};
const create = (objectId = "object") => ({
  action: "create",
  id: randomUUID(),
  body: "Erster Beitrag",
  objectId,
});

test("own edits preserve authorship, geometry and replies, including resolved discussions", () => {
  const command = create();
  const first = changeComments(
    emptyComments(),
    command,
    [object],
    100,
    "Same name",
    "actor-a",
  );
  const reply = changeComments(
    first,
    { action: "reply", threadId: command.id, id: randomUUID(), body: "Answer" },
    [],
    200,
    "Same name",
    "actor-b",
  );
  const resolved = changeComments(
    reply,
    { action: "resolve", threadId: command.id, version: 2, resolved: true },
    [],
    300,
    "Same name",
    "actor-b",
  );
  const edit = {
    action: "edit",
    threadId: command.id,
    messageId: command.id,
    version: 1,
    body: "  Korrigiert Zürich  ",
  };
  const next = changeComments(resolved, edit, [], 400, "New name", "actor-a");
  assert.equal(next.revision, 4);
  assert.equal(next.threads[0].version, 4);
  assert.equal(next.threads[0].resolved, true);
  assert.deepEqual(next.threads[0].anchor, first.threads[0].anchor);
  assert.deepEqual(next.threads[0].messages[1], reply.threads[0].messages[1]);
  assert.deepEqual(next.threads[0].messages[0], {
    ...first.threads[0].messages[0],
    body: "Korrigiert Zürich",
    version: 2,
    editedAt: 400,
  });
  assert.equal(first.threads[0].messages[0].body, command.body);
  assert.equal(
    changeComments(next, { ...edit, version: 2 }, [], 500, "Name", "actor-a"),
    next,
  );
  assert.throws(
    () => changeComments(next, edit, [], 500, "Name", "actor-a"),
    (e) => e.status === 409,
  );
});

test("editing requires stable authorship rather than a matching display name", () => {
  const command = create(null);
  const edit = {
    action: "edit",
    threadId: command.id,
    messageId: command.id,
    version: 1,
    body: "Changed",
  };
  const state = changeComments(
    emptyComments(),
    command,
    [],
    100,
    "Same name",
    "actor-a",
  );
  for (const actor of [undefined, "", "actor-b"])
    assert.throws(
      () => changeComments(state, edit, [], 200, "Same name", actor),
      (e) => e.status === 403,
    );
  const legacy = changeComments(emptyComments(), command, [], 100, "Same name");
  assert.throws(
    () => changeComments(legacy, edit, [], 200, "Same name", "actor-a"),
    (e) => e.status === 403,
  );
  assert.throws(
    () =>
      changeComments(
        state,
        { ...edit, messageId: randomUUID() },
        [],
        200,
        "Same name",
        "actor-a",
      ),
    (e) => e.status === 404,
  );
  assert.throws(
    () => changeComments(state, command, [], 200, "Same name", "actor-b"),
    (e) => e.status === 409,
  );
});

test("edit commands reject impersonation, invalid revisions and empty or excessive text", () => {
  const edit = {
    action: "edit",
    threadId: randomUUID(),
    messageId: randomUUID(),
    version: 1,
    body: "Text",
  };
  assert.equal(commentCommand.safeParse(edit).success, true);
  for (const changes of [
    { authorKey: "fake" },
    { author: "fake" },
    { editedAt: 1 },
    { version: 0 },
    { version: 1.5 },
    { body: " " },
    { body: "a".repeat(2001) },
  ])
    assert.equal(
      commentCommand.safeParse({ ...edit, ...changes }).success,
      false,
    );
});

test("comments on locked objects and the whole board never mutate scene geometry", () => {
  const before = structuredClone(object),
    initial = emptyComments(),
    command = create();
  const state = changeComments(initial, command, [object], 100, "Host");
  assert.deepEqual(initial, emptyComments());
  assert.deepEqual(object, before);
  assert.deepEqual(state.threads[0].anchor, { x: 240, y: 80 });
  assert.equal(state.threads[0].messages[0].author, "Host");
  const general = changeComments(state, create(null), [], 200, "Gast");
  assert.equal(general.threads[1].anchor, null);
  assert.throws(
    () => changeComments(initial, create("foreign"), [object], 100, "Host"),
    (e) => e.status === 409,
  );
});
test("retries of successful creates and replies are idempotent", () => {
  const command = create(),
    state = changeComments(emptyComments(), command, [object], 100, "Host");
  assert.equal(changeComments(state, command, [object], 200, "Host"), state);
  const reply = {
    action: "reply",
    id: randomUUID(),
    threadId: command.id,
    body: "Antwort",
  };
  const next = changeComments(state, reply, [], 200, "Gast");
  assert.equal(changeComments(next, reply, [], 300, "Gast"), next);
  assert.throws(
    () =>
      changeComments(next, { ...reply, body: "Anderer Text" }, [], 300, "Gast"),
    (e) => e.status === 409,
  );
});
test("resolve detects a concurrent reply and reopening retains all messages", () => {
  const command = create(),
    state = changeComments(emptyComments(), command, [object], 100, "Host");
  const replied = changeComments(
    state,
    {
      action: "reply",
      threadId: command.id,
      id: randomUUID(),
      body: "Neue Frage",
    },
    [],
    200,
    "Gast",
  );
  assert.throws(
    () =>
      changeComments(
        replied,
        { action: "resolve", threadId: command.id, version: 1, resolved: true },
        [],
        300,
        "Host",
      ),
    (e) => e.status === 409,
  );
  const resolved = changeComments(
    replied,
    { action: "resolve", threadId: command.id, version: 2, resolved: true },
    [],
    300,
    "Host",
  );
  assert.throws(
    () =>
      changeComments(
        resolved,
        {
          action: "reply",
          threadId: command.id,
          id: randomUUID(),
          body: "Noch eine Frage",
        },
        [],
        400,
        "Host",
      ),
    (e) => e.status === 409,
  );
  const reopened = changeComments(
    resolved,
    { action: "resolve", threadId: command.id, version: 3, resolved: false },
    [],
    400,
    "Host",
  );
  assert.deepEqual(reopened.threads[0].messages, replied.threads[0].messages);
  assert.equal(reopened.threads[0].version, 4);
});
test("comment validation rejects empty, overlong and spoofed-author input while retaining plain text", () => {
  const command = create();
  for (const patch of [
    { body: " \n " },
    { body: "x".repeat(2001) },
    { author: "Fake owner" },
    { objectId: "x".repeat(121) },
    { id: "invalid" },
  ])
    assert.equal(
      commentCommand.safeParse({ ...command, ...patch }).success,
      false,
    );
  const state = changeComments(
    emptyComments(),
    { ...command, body: "<script>alert(1)</script>\n**Klartext**" },
    [object],
    100,
    "Host",
  );
  assert.equal(
    state.threads[0].messages[0].body,
    "<script>alert(1)</script>\n**Klartext**",
  );
});
test("comment thread and reply limits reject excess without changing existing data", () => {
  const command = create(),
    state = changeComments(emptyComments(), command, [object], 100, "Host");
  const full = { ...state, threads: Array(200).fill(state.threads[0]) };
  assert.throws(
    () => changeComments(full, create(), [object], 100, "Host"),
    (e) => e.status === 422,
  );
  const long = {
    ...state,
    threads: [
      {
        ...state.threads[0],
        messages: Array(100).fill(state.threads[0].messages[0]),
      },
    ],
  };
  assert.throws(
    () =>
      changeComments(
        long,
        {
          action: "reply",
          id: randomUUID(),
          threadId: command.id,
          body: "Noch eine",
        },
        [],
        100,
        "Host",
      ),
    (e) => e.status === 422,
  );
});
test("comment pins follow object geometry, aggregate discussions and survive deleted targets", () => {
  const a = changeComments(emptyComments(), create(), [object], 100, "Host");
  const b = changeComments(a, create(), [object], 200, "Host");
  const moved = { ...object, x: 150, y: 200 };
  const pins = commentPins(b.threads, [moved]);
  assert.equal(pins.length, 1);
  assert.equal(pins[0].count, 2);
  assert.equal(pins[0].x, 350);
  assert.equal(pins[0].y, 200);
  assert.equal(
    commentPins(b.threads, [{ ...moved, isDeleted: true }])[0].x,
    240,
  );
  assert.equal(
    commentPins(
      b.threads.map((t) => ({ ...t, resolved: true })),
      [moved],
    ).length,
    0,
  );
});
