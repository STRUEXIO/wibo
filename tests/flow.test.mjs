import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import pg from "pg";
import { createApp } from "../server/app.mjs";
import {
  changeFlow,
  emptyFlow,
  flowDelay,
  agendaFrames,
} from "../shared/flow.mjs";
import { expectedEnd, delayLabel } from "../src/flow-plan.ts";

const frames = [
  { id: "a", title: "Ankommen", minutes: 10 },
  { id: "b", title: "Ideen", minutes: 20 },
  { id: "c", title: "Abschluss", minutes: 15 },
];

test("flow commands: schedule, start, goto, stop with revisions", () => {
  let { flow } = changeFlow(
    emptyFlow(),
    {
      action: "schedule",
      revision: 0,
      startDate: "2026-11-12",
      startTime: "09:00",
    },
    0,
    "Anna",
    frames,
  );
  assert.deepEqual(
    [flow.startDate, flow.startTime, flow.revision],
    ["2026-11-12", "09:00", 1],
  );
  assert.throws(
    () =>
      changeFlow(
        flow,
        { action: "goto", revision: 1, frameId: "b" },
        0,
        "A",
        frames,
      ),
    /läuft nicht/,
  );
  const started = changeFlow(
    flow,
    { action: "start", revision: 1, frameId: "a", autoTimer: true },
    1000,
    "A",
    frames,
  );
  assert.equal(started.entered, true);
  flow = started.flow;
  assert.throws(
    () =>
      changeFlow(
        flow,
        { action: "goto", revision: 1, frameId: "b" },
        0,
        "A",
        frames,
      ),
    (e) => e.status === 409,
  );
  assert.throws(
    () =>
      changeFlow(
        flow,
        { action: "goto", revision: 2, frameId: "x" },
        0,
        "A",
        frames,
      ),
    (e) => e.status === 422,
  );
  const same = changeFlow(
    flow,
    { action: "goto", revision: 2, frameId: "a" },
    5000,
    "A",
    frames,
  );
  assert.equal(same.entered, false);
  flow = changeFlow(
    flow,
    { action: "goto", revision: 2, frameId: "b" },
    13 * 60000,
    "A",
    frames,
  ).flow;
  assert.equal(flow.steps.length, 2);
  flow = changeFlow(flow, { action: "stop", revision: 3 }, 0, "A", frames).flow;
  assert.equal(flow.active, false);
  assert.throws(
    () =>
      changeFlow(
        emptyFlow(),
        {
          action: "schedule",
          revision: 0,
          startDate: "2026-11-12",
          startTime: null,
        },
        0,
        "A",
        frames,
      ),
    /Uhrzeit/,
  );
});

test("delay against plan and expected end", () => {
  const flow = {
    ...emptyFlow(),
    active: true,
    frameId: "b",
    startedAt: 0,
    stepStartedAt: 13 * 60000,
  };
  assert.equal(flowDelay(flow, frames), 3);
  assert.equal(delayLabel(3), "3 Min. hinter Plan");
  assert.equal(delayLabel(0), "im Plan");
  assert.equal(delayLabel(-2), "2 Min. vor Plan");
  assert.equal(delayLabel(358), "5 Std. 58 Min. hinter Plan");
  // b runs 20 min from minute 13 → 33, then c 15 → 48 min.
  assert.equal(expectedEnd(frames, "b", 13 * 60000, 20 * 60000), 48 * 60000);
  // Overrun: now is past b's planned end.
  assert.equal(expectedEnd(frames, "b", 13 * 60000, 40 * 60000), 55 * 60000);
  assert.equal(
    expectedEnd([...frames, { id: "d", title: "Offen" }], "b", 0, 0),
    null,
  );
});

test("agenda frames follow presentation order", () => {
  const frame = (id, index, order, extra = {}) => ({
    id,
    type: "frame",
    index,
    frameOrder: order,
    text: id,
    isDeleted: false,
    ...extra,
  });
  assert.deepEqual(
    agendaFrames([
      frame("x", "1", 1),
      frame("y", "2", 0, { frameMinutes: 5 }),
      frame("z", "3", 2, { isDeleted: true }),
    ]).map((f) => [f.id, f.minutes]),
    [
      ["y", 5],
      ["x", undefined],
    ],
  );
});

const url = process.env.WIBO_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
let admin, db, schema, runtime, base, cookie, viewerCookie;
const board = randomUUID();
before(async () => {
  if (!url) return;
  admin = new pg.Pool({ connectionString: url });
  schema = "wibo_flow_" + randomUUID().replaceAll("-", "");
  await admin.query(`CREATE SCHEMA "${schema}"`);
  db = new pg.Pool({
    connectionString: url,
    options: `-c search_path=${schema}`,
  });
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );
  runtime = createApp(db, { origin, setupKey: "flow-setup-key-0123456" });
  await new Promise((r) => runtime.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${runtime.server.address().port}/api`;
  await db.query(
    "INSERT INTO users (id,email,name,password) VALUES ('u1','a@x.de','Anna','!'),('u2','b@x.de','Ben','!')",
  );
  await db.query("INSERT INTO teams VALUES ('t1','Team')");
  await db.query(
    "INSERT INTO members VALUES ('t1','u1','owner'),('t1','u2','viewer')",
  );
  const f = (id, index, minutes) => ({
    id,
    type: "frame",
    x: 0,
    y: 0,
    width: 400,
    height: 300,
    text: id,
    color: "#ffffff",
    index,
    version: 1,
    versionNonce: 1,
    isDeleted: false,
    z: 0,
    frameOrder: Number(index),
    ...(minutes ? { frameMinutes: minutes } : {}),
  });
  await db.query(
    "INSERT INTO boards (id,team_id,title,scene,updated) VALUES ($1,'t1','Workshop',$2,1)",
    [
      board,
      JSON.stringify({
        elements: [f("a", "0", 10), f("b", "1"), f("c", "2", 5)],
        files: {},
      }),
    ],
  );
  for (const [id, set] of [
    ["u1", (c) => (cookie = c)],
    ["u2", (c) => (viewerCookie = c)],
  ]) {
    const token = randomUUID();
    await db.query("INSERT INTO sessions VALUES ($1,$2,$3)", [
      createHash("sha256").update(token).digest("hex"),
      id,
      Date.now() + 3600000,
    ]);
    set(`wibo=${token}`);
  }
});
after(async () => {
  if (!url) return;
  await runtime.close();
  await db.end();
  await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
  await admin.end();
});
const put = async (c, body) => {
  const r = await fetch(`${base}/boards/${board}/flow`, {
    method: "PUT",
    headers: { cookie: c, origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json() };
};

test(
  "flow API: shared schedule, sections start the timer, viewers read only",
  { skip: !url },
  async () => {
    const get = async () =>
      (
        await (
          await fetch(`${base}/boards/${board}/flow`, {
            headers: { cookie: viewerCookie },
          })
        ).json()
      ).flow;
    assert.equal((await get()).revision, 0);
    assert.equal(
      (await put(viewerCookie, { action: "stop", revision: 0 })).status,
      403,
    );
    let r = await put(cookie, {
      action: "schedule",
      revision: 0,
      startDate: null,
      startTime: "09:30",
    });
    assert.equal(r.status, 200);
    assert.equal((await get()).startTime, "09:30");
    r = await put(cookie, {
      action: "start",
      revision: 1,
      frameId: "a",
      autoTimer: true,
    });
    assert.equal(r.status, 200);
    assert.equal(r.data.timer.status, "running");
    assert.equal(r.data.timer.durationMs, 600000);
    // Section without duration leaves the timer alone.
    r = await put(cookie, { action: "goto", revision: 2, frameId: "b" });
    assert.equal(r.data.timer, undefined);
    r = await put(cookie, { action: "goto", revision: 3, frameId: "c" });
    assert.equal(r.data.timer.durationMs, 300000);
    assert.equal(
      (await put(cookie, { action: "goto", revision: 4, frameId: "zz" }))
        .status,
      422,
    );
    assert.equal(
      (await put(cookie, { action: "goto", revision: 1, frameId: "a" })).status,
      409,
    );
    r = await put(cookie, { action: "stop", revision: 4 });
    assert.equal(r.data.flow.active, false);
    assert.equal(
      (
        await put(cookie, {
          action: "start",
          revision: 5,
          frameId: "a",
          autoTimer: false,
        })
      ).data.timer,
      undefined,
    );
  },
);

test("a start time without date refers to the day the flow started", () => {
  const started = new Date(2026, 10, 12, 9, 40).getTime();
  const flow = {
    ...emptyFlow(),
    startTime: "09:30",
    active: true,
    frameId: "a",
    startedAt: started,
    stepStartedAt: started,
  };
  assert.equal(flowDelay(flow, frames), 10);
  assert.equal(
    flowDelay({ ...flow, startDate: "2026-11-12", startTime: "09:45" }, frames),
    -5,
  );
});
