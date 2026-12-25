import test from "node:test";
import assert from "node:assert/strict";
import {
  FeatureLoadError,
  retryableFeature,
  prepareFeatureReload,
} from "../src/feature-recovery.ts";

const clean = () => ({
  dirty: false,
  saving: false,
  busy: false,
  commentDrafts: false,
  drafts: [],
});
const forbiddenFlush = async () => {
  assert.fail("No save should start");
};

test("feature loads share concurrent requests and cache successful modules", async () => {
  let calls = 0;
  const module = { default: "feature" };
  const resource = retryableFeature(async () => {
    calls++;
    return module;
  });
  const first = resource.load();
  assert.equal(resource.load(), first);
  assert.equal(await first, module);
  assert.equal(await resource.load(), module);
  assert.equal(calls, 1);
});

test("failed imports stay contained without an automatic retry loop; explicit retry can recover", async () => {
  let calls = 0;
  const cause = new Error("missing old chunk");
  const resource = retryableFeature(async () => {
    if (++calls === 1) throw cause;
    return "ready";
  });
  const first = resource.load();
  await assert.rejects(
    first,
    (error) => error instanceof FeatureLoadError && error.cause === cause,
  );
  assert.equal(resource.load(), first);
  await assert.rejects(resource.load(), FeatureLoadError);
  assert.equal(calls, 1);
  resource.retry();
  assert.equal(await resource.load(), "ready");
  assert.equal(calls, 2);
});

test("synchronous loader failures are wrapped without exposing their message to users", async () => {
  const resource = retryableFeature(() => {
    throw new Error("internal asset address");
  });
  await assert.rejects(
    resource.load(),
    (error) =>
      error instanceof FeatureLoadError && !error.message.includes("internal"),
  );
});

test("reload of a clean board needs no save and ignores only the failed feature's opening state", async () => {
  await prepareFeatureReload(
    () => ({ ...clean(), drafts: ["CommandDialog"] }),
    forbiddenFlush,
    "CommandDialog",
  );
  await assert.rejects(
    prepareFeatureReload(
      () => ({ ...clean(), drafts: ["CommandDialog", "TextEditor"] }),
      forbiddenFlush,
      "CommandDialog",
    ),
    /andere Bearbeitung/,
  );
});

test("reload protects running operations, saves and unsent comments before any save attempt", async () => {
  for (const patch of [
    { busy: true },
    { saving: true },
    { commentDrafts: true },
  ]) {
    await assert.rejects(
      prepareFeatureReload(
        () => ({ ...clean(), dirty: true, ...patch }),
        forbiddenFlush,
        "CommandDialog",
      ),
    );
  }
});

test("dirty scene must be explicitly acknowledged by save before reload is allowed", async () => {
  let state = { ...clean(), dirty: true },
    calls = 0;
  await prepareFeatureReload(
    () => state,
    async () => {
      calls++;
      state = clean();
      return true;
    },
    "CommandDialog",
  );
  assert.equal(calls, 1);
  for (const result of [false, undefined, null, {}]) {
    await assert.rejects(
      prepareFeatureReload(
        () => ({ ...clean(), dirty: true }),
        async () => result,
        "CommandDialog",
      ),
      /nicht bestätigt/,
    );
  }
});

test("changes and drafts arriving while saving prevent reload even after a successful save", async () => {
  for (const patch of [
    { dirty: true },
    { saving: true },
    { busy: true },
    { commentDrafts: true },
    { drafts: ["NoteImport"] },
  ]) {
    let state = { ...clean(), dirty: true };
    await assert.rejects(
      prepareFeatureReload(
        () => state,
        async () => {
          state = { ...clean(), ...patch };
          return true;
        },
        "CommandDialog",
      ),
    );
  }
});

test("save rejection propagates and never authorizes reload", async () => {
  await assert.rejects(
    prepareFeatureReload(
      () => ({ ...clean(), dirty: true }),
      async () => {
        throw new Error("offline");
      },
      "CommandDialog",
    ),
    /offline/,
  );
});
