import test from "node:test";
import assert from "node:assert/strict";
import { findGuestLinks } from "../src/guest-library.ts";
import { guestExpiryStatus } from "../shared/invite-status.mjs";

const link = (id, label, role = "viewer", expires = 101, created = 1) =>
  Object.freeze({ id, label, role, expires, created, revision: 0 });
const ids = (rows) => rows.map((row) => row.id);

test("guest search combines normalized literal words, status and rights without mutating entries", () => {
  const rows = Object.freeze([
    link("a", "Zürich Workshop [1]"),
    link("b", "Zürich Workshop [1]", "editor"),
    link("c", "Zürich Workshop [1]", "viewer", 99),
    link("d", "Berlin Workshop"),
  ]);
  assert.deepEqual(
    ids(findGuestLinks(rows, "zurich [1]", "active", "viewer", "newest", 100)),
    ["a"],
  );
  assert.deepEqual(
    ids(
      findGuestLinks(rows, "WORKSHOP zurich", "all", "editor", "newest", 100),
    ),
    ["b"],
  );
  assert.deepEqual(
    ids(findGuestLinks(rows, ".*", "all", "all", "newest", 100)),
    [],
  );
  assert.deepEqual(ids(rows), ["a", "b", "c", "d"]);
});

test("guest expiration boundary moves a link to expired exactly at its expiry without changing rights", () => {
  const rows = [
    link("before", "Vorher", "viewer", 99),
    link("at", "Jetzt", "editor", 100),
    link("after", "Nachher", "editor", 101),
  ];
  assert.deepEqual(
    ids(findGuestLinks(rows, "", "active", "all", "expiry", 100)),
    ["after"],
  );
  assert.deepEqual(
    ids(findGuestLinks(rows, "", "expired", "all", "expiry", 100)),
    ["before", "at"],
  );
  assert.deepEqual(
    ids(findGuestLinks(rows, "", "expired", "editor", "expiry", 101)),
    ["at", "after"],
  );
  assert.equal(findGuestLinks(rows, "", "all", "all", "expiry", 102).length, 3);
});

test("guest sorting uses numeric names, timestamps and stable identifiers for ties", () => {
  const rows = Object.freeze([
    link("c", "Workshop 10", "viewer", 102, 1),
    link("b", "Workshop 2", "viewer", 101, 2),
    link("a", "Workshop 2", "viewer", 101, 2),
  ]);
  for (const sort of ["name", "newest", "expiry"])
    assert.deepEqual(ids(findGuestLinks(rows, "", "all", "all", sort, 100)), [
      "a",
      "b",
      "c",
    ]);
  assert.deepEqual(ids(rows), ["c", "b", "a"]);
});

test("upcoming guest filters include the horizon but exclude expired and later links, combining rights and search", () => {
  const now = 123456789,
    day = 86400000;
  const rows = Object.freeze([
    link("expired", "Workshop", "viewer", now),
    link("soon", "Workshop", "viewer", now + 1),
    link("week", "Workshop", "viewer", now + 7 * day),
    link("after-week", "Workshop", "viewer", now + 7 * day + 1),
    link("month", "Workshop", "viewer", now + 30 * day),
    link("later", "Workshop", "viewer", now + 30 * day + 1),
    link("editor", "Workshop", "editor", now + 1),
    link("different", "Planning", "viewer", now + 1),
  ]);
  assert.deepEqual(
    ids(findGuestLinks(rows, "Workshop", "expiring7", "viewer", "expiry", now)),
    ["soon", "week"],
  );
  assert.deepEqual(
    ids(
      findGuestLinks(rows, "Workshop", "expiring30", "viewer", "expiry", now),
    ),
    ["soon", "week", "after-week", "month"],
  );
  assert.deepEqual(
    ids(
      findGuestLinks(
        rows,
        "Workshop",
        "expiring7",
        "viewer",
        "expiry",
        now + 1,
      ),
    ),
    ["week", "after-week"],
  );
  assert.equal(rows.length, 8);
});

test("guest expiry labels distinguish elapsed immediate and week deadlines at their exact boundaries", () => {
  const now = 123456789,
    day = 86400000;
  assert.equal(guestExpiryStatus(now, now), "Abgelaufen");
  assert.equal(guestExpiryStatus(now + 1, now), "Läuft binnen 24 Std. ab");
  assert.equal(guestExpiryStatus(now + day, now), "Läuft binnen 24 Std. ab");
  assert.equal(
    guestExpiryStatus(now + day + 1, now),
    "Läuft binnen 7 Tagen ab",
  );
  assert.equal(
    guestExpiryStatus(now + 7 * day, now),
    "Läuft binnen 7 Tagen ab",
  );
  assert.equal(guestExpiryStatus(now + 7 * day + 1, now), "Aktiv");
});
