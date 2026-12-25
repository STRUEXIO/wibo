import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  projectInput,
  projectUpdate,
  boardOrganization,
} from "../shared/organization.mjs";
import { filterBoards, defaultLibraryView } from "../src/board-library.ts";
const projects = [
  {
    id: "project",
    title: "Sommerfest",
    description: "",
    color: "#c8eadb",
    revision: 0,
  },
];
const boards = [
  {
    id: "one",
    title: "Ideen 10",
    project_id: "project",
    metadata_version: 0,
    updated: 20,
    favorite: false,
  },
  {
    id: "two",
    title: "Ideen 2",
    project_id: "project",
    metadata_version: 1,
    updated: 10,
    favorite: true,
  },
  {
    id: "three",
    title: "Überblick",
    project_id: null,
    metadata_version: 0,
    updated: 30,
    favorite: true,
  },
];
test("board search combines words, project names, accents and personal favorites without changing input", () => {
  const original = structuredClone(boards);
  assert.deepEqual(
    filterBoards(boards, projects, {
      ...defaultLibraryView,
      query: "  SOMMERFEST  ideen  ",
      favorites: true,
    }).map((b) => b.id),
    ["two"],
  );
  assert.deepEqual(
    filterBoards(boards, projects, {
      ...defaultLibraryView,
      query: "uberblick",
    }).map((b) => b.id),
    ["three"],
  );
  assert.deepEqual(boards, original);
});
test("project and no-project filters compose with search and sorting has deterministic ties", () => {
  assert.deepEqual(
    filterBoards(boards, projects, {
      ...defaultLibraryView,
      project: "none",
    }).map((b) => b.id),
    ["three"],
  );
  assert.deepEqual(
    filterBoards(boards, projects, {
      ...defaultLibraryView,
      project: "project",
      sort: "title",
    }).map((b) => b.id),
    ["two", "one"],
  );
  assert.deepEqual(
    filterBoards(boards, projects, defaultLibraryView).map((b) => b.id),
    ["three", "one", "two"],
  );
  assert.equal(
    filterBoards(boards, projects, {
      ...defaultLibraryView,
      project: "unknown",
    }).length,
    0,
  );
  const ties = [
    { ...boards[0], id: "b" },
    { ...boards[0], id: "a" },
  ];
  assert.deepEqual(
    filterBoards(ties, projects, defaultLibraryView).map((b) => b.id),
    ["a", "b"],
  );
});
test("organization input rejects foreign fields, invalid colors and revisions and normalizes names", () => {
  const project = {
    title: "  Workshop  ",
    description: "  Beschreibung ",
    color: "#c8eadb",
  };
  assert.equal(projectInput.parse(project).title, "Workshop");
  assert.equal(projectInput.parse(project).description, "Beschreibung");
  for (const input of [
    { ...project, title: " " },
    { ...project, title: "x".repeat(81) },
    { ...project, color: "red" },
    { ...project, team_id: "spoof" },
    { ...project, description: "x".repeat(501) },
  ])
    assert.equal(projectInput.safeParse(input).success, false);
  assert.equal(
    projectUpdate.safeParse({ ...project, revision: -1 }).success,
    false,
  );
  assert.ok(
    boardOrganization.safeParse({
      title: "Board",
      projectId: null,
      revision: 0,
    }).success,
  );
  assert.ok(
    boardOrganization.safeParse({
      title: "Board",
      projectId: randomUUID(),
      revision: 2,
    }).success,
  );
  assert.equal(
    boardOrganization.safeParse({
      title: "Board",
      projectId: "fake",
      revision: 0,
    }).success,
    false,
  );
});
