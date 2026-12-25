import test from "node:test";
import assert from "node:assert/strict";
import {
  newParticipantView,
  changeParticipantView,
} from "../src/participant-view.ts";

test("participant criteria reset pagination only on an actual change", () => {
  const current = Object.freeze({
    query: "Zoë",
    role: "viewer",
    activity: "hands",
    limit: 60,
  });
  assert.equal(changeParticipantView(current, {}), current);
  assert.equal(
    changeParticipantView(current, { role: "viewer", activity: "hands" }),
    current,
  );
  for (const change of [
    { query: "" },
    { role: "all" },
    { activity: "sharing" },
  ])
    assert.deepEqual(changeParticipantView(current, change), {
      ...current,
      ...change,
      limit: 20,
    });
  assert.equal(current.limit, 60);
});

test("clearing a participant search preserves filters while new board sessions reset independently", () => {
  const current = {
    query: "Missing",
    role: "viewer",
    activity: "hands",
    limit: 40,
  };
  assert.deepEqual(changeParticipantView(current, { query: "" }), {
    query: "",
    role: "viewer",
    activity: "hands",
    limit: 20,
  });
  const first = newParticipantView();
  first.query = "Private query";
  first.limit = 60;
  assert.deepEqual(newParticipantView(), {
    query: "",
    role: "all",
    activity: "all",
    limit: 20,
  });
});
