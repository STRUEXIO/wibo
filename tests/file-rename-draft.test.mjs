import test from "node:test";
import assert from "node:assert/strict";
import {
  newFileRenameDraft,
  fileRenameDirty,
  finishFileRename,
  confirmedFileRename,
  checkedFileRename,
} from "../src/file-rename-draft.ts";
import { boardExitBlockers } from "../src/board-exit.ts";
const file = () => ({
  id: crypto.randomUUID(),
  name: "Workshop.v2.PDF",
  size: 4,
  created: 1,
  revision: 3,
  media_type: null,
  width: null,
  height: null,
});

test("rename receipts must confirm the exact file, normalized name and next revision", () => {
  const draft = { ...newFileRenameDraft(file()), stem: "  Neu  " };
  const receipt = { id: draft.file.id, name: "Neu.PDF", revision: 4 };
  assert.deepEqual(confirmedFileRename(draft, receipt), receipt);
  for (const invalid of [
    null,
    {},
    [],
    { ...receipt, id: "other" },
    { ...receipt, name: "Other.PDF" },
    { ...receipt, revision: 3 },
    { ...receipt, revision: 5 },
    { ...receipt, revision: "4" },
  ])
    assert.throws(() => confirmedFileRename(draft, invalid));
  const unchanged = newFileRenameDraft(file());
  assert.equal(confirmedFileRename(unchanged, unchanged.file).revision, 3);
});

test("fresh rename checks distinguish saved, unchanged, conflicting and missing files", () => {
  const draft = { ...newFileRenameDraft(file()), stem: "Neu" };
  assert.equal(
    checkedFileRename(draft, [{ ...draft.file, name: "Neu.PDF", revision: 4 }]),
    "saved",
  );
  assert.equal(
    checkedFileRename(draft, [{ ...draft.file, name: "Neu.PDF", revision: 8 }]),
    "saved",
  );
  assert.equal(checkedFileRename(draft, [draft.file]), "unchanged");
  assert.equal(
    checkedFileRename(draft, [
      { ...draft.file, name: "Team.PDF", revision: 4 },
    ]),
    "changed",
  );
  assert.equal(
    checkedFileRename(draft, [{ ...draft.file, revision: 5 }]),
    "changed",
  );
  assert.equal(checkedFileRename(draft, [file()]), "missing");
  assert.equal(checkedFileRename(draft, []), "missing");
});

test("malformed or older rename reads cannot release an uncertain attempt", () => {
  const draft = { ...newFileRenameDraft(file()), stem: "Neu" };
  for (const invalid of [
    null,
    {},
    [draft.file, draft.file],
    ...[
      { name: "Neu.PDF", revision: 3 },
      { revision: 2 },
      { revision: 4.5 },
      { revision: "4" },
      { revision: 2147483648 },
      { name: null },
      { name: "" },
    ].map((override) => [{ ...draft.file, ...override }]),
  ])
    assert.throws(() => checkedFileRename(draft, invalid));
});

test("uncertain rename and check failures retain the desired name without rebasing or resubmitting", () => {
  const submitted = {
    ...newFileRenameDraft(file()),
    stem: "Neu",
    pending: true,
  };
  const uncertain = finishFileRename(submitted, submitted, "Unklar", true);
  assert.equal(uncertain.uncertain, true);
  assert.equal(uncertain.pending, false);
  assert.equal(uncertain.stem, "Neu");
  const checking = { ...uncertain, pending: true, checking: true };
  const failed = finishFileRename(
    checking,
    checking,
    "Prüfen fehlgeschlagen",
    true,
  );
  assert.equal(failed.uncertain, true);
  assert.equal(failed.checking, false);
  const checked = finishFileRename(checking, checking, "Noch unverändert");
  assert.equal(checked.uncertain, false);
  assert.equal(checked.stem, "Neu");
  assert.deepEqual(checked.file, submitted.file);
  assert.equal(finishFileRename(checked, checking), checked);
});

test("rename draft snapshots the original revision and suffix without changing the file", () => {
  const original = file(),
    draft = newFileRenameDraft(original);
  assert.equal(draft.stem, "Workshop.v2");
  assert.equal(fileRenameDirty(draft), false);
  original.name = "Anderer Name.PDF";
  original.revision = 4;
  assert.equal(draft.file.name, "Workshop.v2.PDF");
  assert.equal(draft.file.revision, 3);
  assert.equal(fileRenameDirty(draft), false);
});
test("empty invalid and whitespace edits remain protected until restored or discarded", () => {
  const draft = newFileRenameDraft(file());
  for (const stem of ["", "  ", "Anderer/Name", " Workshop.v2", "Geplant"])
    assert.equal(fileRenameDirty({ ...draft, stem }), true);
  assert.equal(fileRenameDirty({ ...draft, stem: "Workshop.v2" }), false);
  assert.equal(fileRenameDirty(undefined), false);
});
test("rename completion clears only its submitted draft and retains failed input", () => {
  const submitted = {
    ...newFileRenameDraft(file()),
    stem: "Neuer Name",
    pending: true,
  };
  assert.equal(finishFileRename(submitted, submitted), undefined);
  const failure = finishFileRename(submitted, submitted, "Konflikt");
  assert.equal(failure.stem, "Neuer Name");
  assert.equal(failure.file.revision, 3);
  assert.equal(failure.pending, false);
  assert.equal(failure.error, "Konflikt");
  const newer = { ...failure, stem: "Noch neuer" };
  assert.equal(finishFileRename(newer, submitted), newer);
  assert.equal(finishFileRename(newer, submitted, "Später Fehler"), newer);
  assert.equal(
    finishFileRename(undefined, submitted, "Später Fehler"),
    undefined,
  );
});
test("dirty file names block board exit independently of active requests", () => {
  const state = {
    files: false,
    comments: false,
    text: false,
    operation: false,
    dirty: false,
    saving: false,
    fileDraft: true,
  };
  assert.deepEqual(
    boardExitBlockers(state).map((b) => b.kind),
    ["fileDraft"],
  );
  assert.deepEqual(
    boardExitBlockers({ ...state, files: true }).map((b) => b.kind),
    ["files", "fileDraft"],
  );
  assert.deepEqual(boardExitBlockers({ ...state, fileDraft: false }), []);
});
