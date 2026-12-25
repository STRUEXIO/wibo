import test from "node:test";
import assert from "node:assert/strict";
import {
  elementLink,
  readElementTarget,
  findElementTarget,
} from "../src/element-link.ts";
import { newItem } from "../src/model.ts";
import { boardCommands } from "../src/board-commands.ts";

const guest = "a".repeat(64);
test("element links retain deployment path and encode targets while stripping unrelated parameters and credentials", () => {
  const link = elementLink(
    `https://user:password@example.org/wibo/?board=old&token=secret&foo=bar#guest=${guest}`,
    "board new",
    "Zürich & Rahmen #1?",
  );
  const url = new URL(link);
  assert.equal(url.origin, "https://example.org");
  assert.equal(url.pathname, "/wibo/");
  assert.deepEqual(
    [...url.searchParams],
    [
      ["board", "board new"],
      ["object", "Zürich & Rahmen #1?"],
    ],
  );
  assert.equal(url.hash, "");
  assert.equal(url.username, "");
  assert.equal(url.password, "");
  assert.deepEqual(readElementTarget(url.search), {
    id: "Zürich & Rahmen #1?",
    invalid: false,
  });
  assert.ok(!link.includes("secret"));
});
test("guest access is omitted by default and included only through the explicit argument", () => {
  const base = `https://example.org/?board=old#guest=${guest}&secret=other`;
  assert.equal(new URL(elementLink(base, "board", "object")).hash, "");
  const url = new URL(elementLink(base, "board", "object", guest));
  assert.deepEqual(
    [...new URLSearchParams(url.hash.slice(1))],
    [["guest", guest]],
  );
  assert.equal(url.searchParams.get("object"), "object");
  for (const value of [
    "invalid",
    "a".repeat(63),
    "a".repeat(65),
    "a".repeat(63) + "&",
  ])
    assert.throws(
      () => elementLink(base, "board", "object", value),
      /Gastzugang/,
    );
});
test("malformed link targets and unsupported origins fail without guessing a different element", () => {
  for (const search of [
    "?object=",
    "?object=a&object=b",
    "?object=" + "x".repeat(101),
  ])
    assert.deepEqual(readElementTarget(search), { invalid: true });
  assert.deepEqual(readElementTarget("?board=a"), { invalid: false });
  for (const base of [
    "javascript:alert(1)",
    "data:text/html,hello",
    "file:///tmp/test",
    "not a url",
  ])
    assert.throws(() => elementLink(base, "board", "object"));
  for (const id of ["", "x".repeat(101)]) {
    assert.throws(() => elementLink("https://example.org/", id, "object"));
    assert.throws(() => elementLink("https://example.org/", "board", id));
  }
});
test("links support exact boundary identifiers and special characters without query injection", () => {
  for (const id of [
    "x".repeat(100),
    " ",
    "quote\"'<>&=/#?",
    "日本語",
    "a+b%20c",
  ]) {
    const url = new URL(elementLink("http://localhost:8097/", "board", id));
    assert.equal(url.searchParams.size, 2);
    assert.deepEqual(readElementTarget(url.search), { id, invalid: false });
  }
});
test("target resolution stays read-only and respects deleted and board-local identities", () => {
  const locked = {
    ...newItem("frame", 4000, -2000),
    id: "locked",
    lock: "all",
    groupPath: ["outer", "inner"],
  };
  const other = {
    ...newItem("rectangle", 0, 0),
    id: "other",
    lock: "position",
  };
  const removed = {
    ...newItem("rectangle", 0, 0),
    id: "removed",
    isDeleted: true,
  };
  const items = [locked, other, removed],
    original = structuredClone(items);
  assert.equal(
    findElementTarget(items, { id: "locked", invalid: false }).item,
    locked,
  );
  assert.equal(
    findElementTarget(items, { id: "other", invalid: false }).item,
    other,
  );
  assert.ok(findElementTarget(items, { id: "removed", invalid: false }).error);
  assert.ok(findElementTarget(items, { id: "foreign", invalid: false }).error);
  assert.ok(findElementTarget(items, { id: "locked", invalid: true }).error);
  assert.deepEqual(findElementTarget(items, { invalid: false }), {});
  assert.deepEqual(items, original);
});
test("element links are available to viewers and locked selections but require exactly one live element", () => {
  const item = { ...newItem("rectangle", 0, 0), lock: "all" };
  const command = (items, selected, writable) =>
    boardCommands({ items, selected, writable, undo: false, redo: false }).find(
      (command) => command.id === "element-link",
    );
  assert.equal(command([item], [item.id], false).disabledReason, undefined);
  assert.equal(command([item], [item.id], true).disabledReason, undefined);
  assert.ok(command([item], [], true).disabledReason);
  assert.ok(
    command([{ ...item, isDeleted: true }], [item.id], true).disabledReason,
  );
  const second = newItem("rectangle", 0, 0);
  assert.ok(command([item, second], [item.id, second.id], true).disabledReason);
});
