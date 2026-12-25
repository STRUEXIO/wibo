import test from "node:test";
import assert from "node:assert/strict";
import {
  accountResults,
  accountInput,
  accountChanges,
  accountSessionsEnd,
} from "../src/account-management.ts";
const account = (id, name, email, admin = false, disabled = false) => ({
  id,
  name,
  email,
  admin,
  disabled,
  revision: 2,
});
const rows = [
  account("a", "Person 10", "ten@example.invalid"),
  account("b", "Person 2", "two@example.invalid", true),
  account("c", "Jörg Weiß", "joerg@example.invalid", true, true),
  account("d", "Person 1", "one@example.invalid"),
];
test("account filters combine status and role without hiding disabled administrators' role", () => {
  assert.deepEqual(
    accountResults(rows, "", "all", "admin", "name").map((a) => a.id),
    ["c", "b"],
  );
  assert.deepEqual(
    accountResults(rows, "", "disabled", "admin", "name").map((a) => a.id),
    ["c"],
  );
  assert.deepEqual(
    accountResults(rows, "", "active", "member", "name").map((a) => a.id),
    ["d", "a"],
  );
});
test("account search requires all words across name/email and normalizes Unicode without regex interpretation", () => {
  assert.deepEqual(
    accountResults(rows, " JO\u0308RG  example ", "all", "all", "name").map(
      (a) => a.id,
    ),
    ["c"],
  );
  assert.equal(accountResults(rows, ".*", "all", "all", "name").length, 0);
  assert.equal(
    accountResults(rows, "Person missing", "all", "all", "name").length,
    0,
  );
});
test("directory sorting is natural, deterministic and does not mutate source arrays", () => {
  assert.deepEqual(
    accountResults(rows, "Person", "all", "all", "name").map((a) => a.id),
    ["d", "b", "a"],
  );
  assert.deepEqual(
    accountResults(rows, "Person", "all", "all", "email").map((a) => a.id),
    ["d", "a", "b"],
  );
  assert.deepEqual(
    rows.map((a) => a.id),
    ["a", "b", "c", "d"],
  );
  const same = [
    account("z", "Same", "same@example.invalid"),
    account("a", "Same", "same@example.invalid"),
  ];
  assert.deepEqual(
    accountResults(same, "", "all", "all", "name").map((a) => a.id),
    ["a", "z"],
  );
});
test("review matches submitted normalization and excludes identity and unrelated properties", () => {
  const before = rows[0],
    draft = {
      ...before,
      name: " New name ",
      email: " NEW@example.invalid ",
      admin: true,
      disabled: true,
      secret: "excluded",
    };
  assert.deepEqual(accountInput(draft), {
    name: "New name",
    email: "new@example.invalid",
    admin: true,
    disabled: true,
    revision: 2,
  });
  assert.deepEqual(
    accountChanges(before, draft).map((c) => [c.field, c.after]),
    [
      ["Name", "New name"],
      ["E-Mail", "new@example.invalid"],
      ["Instanzrolle", "Administration"],
      ["Kontostatus", "Deaktiviert"],
    ],
  );
  assert.equal(
    accountChanges(before, {
      ...before,
      name: " Person 10 ",
      email: "TEN@example.invalid",
    }).length,
    0,
  );
});
test("session warning follows server semantics for name, role, email, suspension and reactivation", () => {
  const before = rows[0];
  assert.equal(accountSessionsEnd(before, { ...before, name: "Other" }), false);
  assert.equal(
    accountSessionsEnd(before, { ...before, email: "TEN@example.invalid" }),
    false,
  );
  for (const change of [
    { admin: true },
    { disabled: true },
    { email: "other@example.invalid" },
  ])
    assert.equal(accountSessionsEnd(before, { ...before, ...change }), true);
  assert.equal(
    accountSessionsEnd({ ...before, disabled: true }, before),
    false,
  );
  assert.equal(
    accountSessionsEnd(
      { ...before, disabled: true },
      { ...before, disabled: true, name: "Other" },
    ),
    true,
  );
});
