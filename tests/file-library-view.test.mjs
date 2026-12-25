import test from "node:test";
import assert from "node:assert/strict";
import {
  newFileLibraryView,
  changeFileLibraryView,
  reviewFileLibraryView,
} from "../src/file-library-view.ts";

test("new boards receive independent unfiltered file views", () => {
  const first = newFileLibraryView(),
    second = newFileLibraryView();
  first.query = "Privater Suchbegriff";
  first.limit = 60;
  assert.deepEqual(second, {
    query: "",
    kind: "all",
    sort: "newest",
    usageFilter: "all",
    limit: 20,
  });
});

test("unchanged criteria keep expanded results while actual changes reset pagination", () => {
  const current = {
    query: "Plan",
    kind: "image",
    sort: "name",
    usageFilter: "unplaced",
    limit: 60,
  };
  assert.equal(changeFileLibraryView(current, { sort: "name" }), current);
  assert.equal(changeFileLibraryView(current, {}), current);
  for (const change of [
    { query: "Plan 2" },
    { kind: "pdf" },
    { sort: "largest" },
    { usageFilter: "all" },
  ]) {
    assert.deepEqual(changeFileLibraryView(current, change), {
      ...current,
      ...change,
      limit: 20,
    });
  }
  assert.equal(current.limit, 60);
});

test("clearing file filters preserves the explicitly chosen sort", () => {
  const current = {
    query: "Nicht vorhanden",
    kind: "pdf",
    sort: "name",
    usageFilter: "retained",
    limit: 40,
  };
  assert.deepEqual(
    changeFileLibraryView(current, {
      query: "",
      kind: "all",
      usageFilter: "all",
    }),
    {
      query: "",
      kind: "all",
      sort: "name",
      usageFilter: "all",
      limit: 20,
    },
  );
});

test("explicit import recovery resets stale searches and pagination for each entry point", () => {
  assert.deepEqual(reviewFileLibraryView("all"), newFileLibraryView());
  assert.deepEqual(reviewFileLibraryView("image"), {
    ...newFileLibraryView(),
    kind: "image",
    usageFilter: "unplaced",
  });
  const modified = reviewFileLibraryView("image");
  modified.query = "Verfeinert";
  modified.limit = 40;
  assert.equal(reviewFileLibraryView("image").query, "");
  assert.equal(reviewFileLibraryView("image").limit, 20);
});
