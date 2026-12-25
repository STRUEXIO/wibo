import test from "node:test";
import assert from "node:assert/strict";
import {
  fileNameParts,
  renamedFileName,
  fileRenameInput,
} from "../shared/file-names.mjs";

test("file name parts preserve exact suffixes and treat dotfiles and extensionless names explicitly", () => {
  assert.deepEqual(fileNameParts("Workshop.v2.PDF"), {
    stem: "Workshop.v2",
    extension: ".PDF",
  });
  assert.deepEqual(fileNameParts(".env"), { stem: ".env", extension: "" });
  assert.deepEqual(fileNameParts("README"), { stem: "README", extension: "" });
  assert.equal(renamedFileName("A.PDF", "  Zürich [2]  "), "Zürich [2].PDF");
  assert.equal(renamedFileName("image.webp", "Plan.v2"), "Plan.v2.webp");
});
test("rename commands reject unknown fields, invalid revisions and unsafe names", () => {
  for (const stem of [
    "",
    " ",
    ".",
    "..",
    "a.",
    "a/b",
    "a\\b",
    "a\nname",
    "a\u0000b",
    "a\u0085b",
    "a:b",
    "a?b",
    "a*b",
    "<name>",
  ])
    assert.equal(
      fileRenameInput.safeParse({ stem, revision: 0 }).success,
      false,
      stem,
    );
  for (const extra of [
    { revision: -1 },
    { revision: 0.5 },
    { revision: "0" },
    { revision: 2147483647 },
    { name: "forged.pdf" },
    { id: "other" },
    { data: "overwrite" },
  ])
    assert.equal(
      fileRenameInput.safeParse({ stem: "Budget", revision: 0, ...extra })
        .success,
      false,
    );
});
test("file rename enforces the complete name limit including suffix without truncating", () => {
  assert.equal(renamedFileName("A.webp", "a".repeat(175)).length, 180);
  assert.throws(() => renamedFileName("A.webp", "a".repeat(176)));
  assert.equal(renamedFileName("README", "a".repeat(180)).length, 180);
  assert.throws(() => renamedFileName("README", "a".repeat(181)));
});
test("extensionless files cannot acquire a suffix through rename and ordinary suffixes never change", () => {
  assert.throws(() => renamedFileName("README", "Readme.pdf"));
  assert.equal(renamedFileName("README", "Read me"), "Read me");
  assert.equal(renamedFileName(".env", ".settings"), ".settings");
  assert.equal(renamedFileName("Budget.pdf", "Budget.txt"), "Budget.txt.pdf");
});
