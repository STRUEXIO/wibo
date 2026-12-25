import test from "node:test";
import assert from "node:assert/strict";
import { findComments, commentExcerpt } from "../src/comment-search.ts";
import { newItem } from "../src/model.ts";

const message = (id, body, author = "Anna") => ({
  id,
  body,
  author,
  createdAt: 1,
});
const thread = (
  id,
  objectId = null,
  messages = [message(id, "Workshop planen")],
  updatedAt = 1,
) => ({
  id,
  objectId,
  messages,
  updatedAt,
  createdAt: 1,
  version: 1,
  resolved: false,
  anchor: null,
});
const object = {
  ...newItem("rectangle", 0, 0),
  id: "card",
  text: "Budget für Zürich",
  lock: "all",
};

test("comment search combines words across author, replies and object reference without joining unrelated threads", () => {
  const discussion = thread("a", "card", [
    message("a", "Wie gehen wir vor?"),
    message("reply", "Réserve für nächste Woche", "Béla"),
  ]);
  const hits = findComments(
    [discussion],
    [object],
    " ZURICH   bela reserve ",
    "all",
  );
  assert.equal(hits.length, 1);
  assert.deepEqual(hits[0].matchedMessageIds, ["reply"]);
  assert.equal(hits[0].previewAuthor, "Béla");
  assert.equal(hits[0].previewReply, true);
  assert.equal(hits[0].targetMatch, true);
  assert.match(hits[0].preview, /Réserve/);
  assert.equal(
    findComments(
      [
        thread("a", null, [message("a", "rot")]),
        thread("b", null, [message("b", "blau")]),
      ],
      [],
      "rot blau",
      "all",
    ).length,
    0,
  );
});

test("scope distinguishes board discussions from exact selection and never broadens an absent selection", () => {
  const data = [thread("a"), thread("b", "card"), thread("c", "other")];
  assert.deepEqual(
    findComments(data, [object], "", "board").map((h) => h.thread.id),
    ["a"],
  );
  assert.deepEqual(
    findComments(data, [object], "", "selection", "card").map(
      (h) => h.thread.id,
    ),
    ["b"],
  );
  assert.deepEqual(findComments(data, [object], "", "selection"), []);
  assert.deepEqual(
    findComments(data, [object], "", "selection", "missing"),
    [],
  );
  assert.equal(findComments(data, [object], "", "all").length, 3);
});

test("removed objects keep their discussion searchable without exposing old object text", () => {
  const data = [thread("a", "card", [message("a", "Offene Rückfrage")])];
  assert.equal(findComments(data, [object], "budget", "all").length, 1);
  const removed = [{ ...object, isDeleted: true }];
  assert.equal(findComments(data, removed, "budget", "all").length, 0);
  const hit = findComments(data, removed, "entfernt rückfrage", "all")[0];
  assert.equal(hit.targetLabel, "Objekt entfernt");
  assert.deepEqual(hit.matchedMessageIds, ["a"]);
  assert.equal(findComments(data, [], "rückfrage", "all").length, 1);
});

test("search includes resolved discussions and the entire snapshot beyond the first display page", () => {
  const data = Array.from({ length: 200 }, (_, i) => ({
    ...thread(`t${i}`, null, [message(`m${i}`, `Beitrag ${i}`)], i),
    resolved: i % 2 === 0,
  }));
  assert.equal(findComments(data, [], "", "all").length, 200);
  assert.equal(
    findComments(data, [], "Beitrag 199", "all")[0].thread.id,
    "t199",
  );
  assert.equal(
    findComments(data, [], "Beitrag 198", "all")[0].thread.resolved,
    true,
  );
});

test("result ordering is deterministic and search never mutates frozen snapshots", () => {
  const a = thread("a", null, [message("a", "Gemeinsam")], 4);
  const b = thread("b", null, [message("b", "Gemeinsam")], 4);
  const c = thread("c", null, [message("c", "Gemeinsam")], 8);
  for (const t of [a, b, c]) {
    t.messages.forEach(Object.freeze);
    Object.freeze(t.messages);
    Object.freeze(t);
  }
  const data = Object.freeze([b, a, c]);
  assert.deepEqual(
    findComments(data, [], "gemeinsam", "all").map((h) => h.thread.id),
    ["c", "a", "b"],
  );
  assert.deepEqual(
    data.map((t) => t.id),
    ["b", "a", "c"],
  );
});

test("search uses literal text, author names and whitespace normalization without interpreting markup or patterns", () => {
  const data = [
    thread("a", null, [message("a", "<script>.* [Budget]", "Ümit")]),
  ];
  assert.equal(findComments(data, [], ".* [budget] umit", "all").length, 1);
  assert.equal(findComments(data, [], "^script$", "all").length, 0);
  const hit = findComments(data, [], " \n ", "all")[0];
  assert.deepEqual(hit.matchedMessageIds, []);
  assert.equal(hit.targetMatch, false);
  assert.equal(hit.preview, "<script>.* [Budget]");
});

test("long previews center a late keyword and preserve original spelling", () => {
  const body =
    "Einleitung ".repeat(80) + "Réserve fürs Team " + "Abschluss ".repeat(30);
  const excerpt = commentExcerpt(body, ["reserve"]);
  assert.match(excerpt, /Réserve fürs Team/);
  assert.ok(excerpt.startsWith("…") && excerpt.endsWith("…"));
  assert.ok(excerpt.length <= 182);
  assert.equal(commentExcerpt("Kurzer Text", []), "Kurzer Text");
});

test("new replies, status changes and object renames are reflected on the next snapshot", () => {
  const old = thread("a", "card");
  assert.equal(findComments([old], [object], "freigabe", "all").length, 0);
  const next = {
    ...old,
    resolved: true,
    messages: [...old.messages, message("reply", "Freigabe liegt vor")],
  };
  const hit = findComments(
    [next],
    [{ ...object, text: "Projektstart" }],
    "freigabe projektstart",
    "all",
  )[0];
  assert.equal(hit.thread.resolved, true);
  assert.equal(hit.previewReply, true);
  assert.equal(hit.targetLabel, "Projektstart");
  assert.equal(old.messages.length, 1);
});
