import test from "node:test";
import assert from "node:assert/strict";
import {
  resourceDraft,
  resourceDirty,
  resourcePayload,
} from "../src/resource-draft.ts";
import { teamMemberResults } from "../src/team-directory.ts";

test("creation draft detects title, credentials and changed project without treating the initial project as an edit", () => {
  const initial = resourceDraft("project-a");
  assert.equal(resourceDirty("board", initial, "project-a"), false);
  assert.equal(
    resourceDirty("board", { ...initial, projectId: "" }, "project-a"),
    true,
  );
  assert.equal(resourceDirty("team", { ...initial, name: " " }, ""), true);
  assert.equal(
    resourceDirty("user", { ...initial, password: "only-secret" }, ""),
    true,
  );
  assert.equal(
    resourceDirty("user", { ...initial, email: "user@example.invalid" }, ""),
    true,
  );
});
test("resource payloads send only relevant fields and never attach credentials to boards or teams", () => {
  const draft = {
    name: " Title ",
    email: " USER@example.invalid ",
    password: " secret with spaces ",
    projectId: "project-a",
  };
  assert.deepEqual(resourcePayload("board", draft), {
    title: "Title",
    projectId: "project-a",
  });
  assert.deepEqual(resourcePayload("board", { ...draft, projectId: "" }), {
    title: "Title",
    projectId: null,
  });
  assert.deepEqual(resourcePayload("team", draft), { name: "Title" });
  assert.deepEqual(resourcePayload("user", draft), {
    name: "Title",
    email: "user@example.invalid",
    password: " secret with spaces ",
  });
  assert.equal(draft.name, " Title ");
});
const members = [
  {
    id: "1",
    name: "Team 10",
    email: "a@example.invalid",
    role: "owner",
    disabled: true,
    revision: "a",
  },
  {
    id: "2",
    name: "Team 2",
    email: "b@example.invalid",
    role: "owner",
    disabled: false,
    revision: "b",
  },
  {
    id: "3",
    name: "Jörg Weiß",
    email: "c@example.invalid",
    role: "viewer",
    disabled: false,
    revision: "c",
  },
];
test("team role and account status filters combine independently and retain disabled ownership", () => {
  assert.deepEqual(
    teamMemberResults(members, "", "owner", "disabled").map((m) => m.id),
    ["1"],
  );
  assert.deepEqual(
    teamMemberResults(members, "", "owner", "active").map((m) => m.id),
    ["2"],
  );
  assert.deepEqual(teamMemberResults(members, "", "viewer", "disabled"), []);
});
test("member search handles normalized words across identity fields and sorts names naturally without mutation", () => {
  assert.deepEqual(
    teamMemberResults(members, "TEAM", "all", "all").map((m) => m.id),
    ["2", "1"],
  );
  assert.deepEqual(
    teamMemberResults(members, " JO\u0308RG example ", "all", "all").map(
      (m) => m.id,
    ),
    ["3"],
  );
  assert.deepEqual(teamMemberResults(members, ".*", "all", "all"), []);
  assert.deepEqual(
    members.map((m) => m.id),
    ["1", "2", "3"],
  );
});
