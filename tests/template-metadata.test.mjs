import test from "node:test";
import assert from "node:assert/strict";
import {
  templatePatchInput,
  changeTemplateMetadata,
} from "../shared/template-metadata.mjs";
const previous = {
  title: "Original",
  description: "Ablauf",
  archived: false,
  revision: 0,
  scene: { elements: [{ id: "one", lock: "all" }] },
  created: 123,
};
test("template metadata trims Unicode text and preserves scene, assets and creation metadata", () => {
  const before = structuredClone(previous);
  const result = changeTemplateMetadata(previous, {
    title: " Zürich ",
    description: "\n<script>Nur Text</script>\nZeile 2 ",
    revision: 0,
  });
  assert.equal(result.title, "Zürich");
  assert.equal(result.description, "<script>Nur Text</script>\nZeile 2");
  assert.equal(result.revision, 1);
  assert.equal(result.scene, previous.scene);
  assert.equal(result.created, 123);
  assert.equal(result.archived, false);
  assert.deepEqual(previous, before);
});
test("metadata validation rejects absent revisions, mixed operations, unknown fields and excessive lengths", () => {
  for (const input of [
    { title: "A", description: "" },
    { title: " ", description: "", revision: 0 },
    { title: "a".repeat(121), description: "", revision: 0 },
    { title: "A", description: "b".repeat(501), revision: 0 },
    { title: "A", description: "", revision: -1 },
    { title: "A", description: "", revision: 1.5 },
    { title: "A", description: "", revision: 2147483647 },
    { title: "A", description: "", revision: 0, archived: true },
    { title: "A", description: "", revision: 0, scene: {} },
    { archived: true, description: "" },
  ])
    assert.equal(
      templatePatchInput.safeParse(input).success,
      false,
      JSON.stringify(input),
    );
  assert.equal(
    templatePatchInput.safeParse({ title: "A", description: "", revision: 0 })
      .success,
    true,
  );
  assert.equal(templatePatchInput.safeParse({ archived: true }).success, true);
});
test("renaming and archiving share a revision and stale no-ops cannot override newer data", () => {
  const renamed = changeTemplateMetadata(previous, {
    title: "Neu",
    description: "",
    revision: 0,
  });
  assert.throws(
    () => changeTemplateMetadata(renamed, { archived: true, revision: 0 }),
    (e) => e.status === 409,
  );
  const archived = changeTemplateMetadata(renamed, {
    archived: true,
    revision: 1,
  });
  assert.equal(archived.revision, 2);
  assert.throws(
    () =>
      changeTemplateMetadata(archived, {
        title: "Neu",
        description: "",
        revision: 1,
      }),
    (e) => e.status === 409,
  );
  const edited = changeTemplateMetadata(archived, {
    title: "Im Archiv",
    description: "",
    revision: 2,
  });
  assert.equal(edited.archived, true);
  const restored = changeTemplateMetadata(edited, {
    archived: false,
    revision: 3,
  });
  assert.equal(restored.title, "Im Archiv");
  assert.equal(restored.revision, 4);
});
test("unchanged values preserve revision while legacy archive commands and protected builtins are handled", () => {
  assert.equal(
    changeTemplateMetadata(previous, {
      title: " Original ",
      description: "Ablauf",
      revision: 0,
    }),
    previous,
  );
  assert.equal(
    changeTemplateMetadata(previous, { archived: false, revision: 0 }),
    previous,
  );
  assert.equal(
    changeTemplateMetadata(previous, { archived: true }).revision,
    1,
  );
  assert.throws(
    () =>
      changeTemplateMetadata(
        { ...previous, builtin: true },
        { title: "Neu", description: "", revision: 0 },
      ),
    (e) => e.status === 422,
  );
  assert.throws(
    () =>
      changeTemplateMetadata(
        { ...previous, revision: 2147483647 },
        { archived: true },
      ),
    (e) => e.status === 422,
  );
});
