import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emptyTimer,
  changeTimer,
  timerRemaining,
  timerPhase,
  timerCommand,
  formatTimer,
} from "../shared/timer.mjs";

test("timer start, pause and resume preserve elapsed time independently of client clocks", () => {
  const initial = emptyTimer(),
    running = changeTimer(
      initial,
      { action: "start", seconds: 60, revision: 0 },
      1000,
      "Host",
    );
  assert.equal(initial.revision, 0);
  assert.equal(running.endsAt, 61000);
  const paused = changeTimer(
    running,
    { action: "pause", revision: 1 },
    11234,
    "Editor",
  );
  assert.equal(timerRemaining(paused, 900000), 49766);
  assert.equal(paused.endsAt, null);
  const resumed = changeTimer(
    paused,
    { action: "resume", revision: 2 },
    1000000,
    "Host",
  );
  assert.equal(resumed.endsAt, 1049766);
  assert.equal(timerRemaining(resumed, 1001000), 48766);
  assert.equal(resumed.updatedBy, "Host");
});
test("timer extension and reset preserve configured duration and revision", () => {
  const running = changeTimer(
    emptyTimer(),
    { action: "start", seconds: 30, revision: 0 },
    1000,
    "Host",
  );
  const longer = changeTimer(
    running,
    { action: "extend", revision: 1 },
    6000,
    "Host",
  );
  assert.equal(longer.endsAt, 91000);
  const paused = changeTimer(
    longer,
    { action: "pause", revision: 2 },
    11000,
    "Host",
  );
  const pausedLonger = changeTimer(
    paused,
    { action: "extend", revision: 3 },
    100000,
    "Host",
  );
  assert.equal(pausedLonger.remainingMs, 140000);
  assert.equal(pausedLonger.endsAt, null);
  const reset = changeTimer(
    pausedLonger,
    { action: "reset", revision: 4 },
    200000,
    "Host",
  );
  assert.equal(reset.status, "idle");
  assert.equal(reset.remainingMs, 30000);
  assert.equal(reset.revision, 5);
});
test("expired timers stay at zero across late arrivals and cannot be paused or extended", () => {
  const running = changeTimer(
    emptyTimer(),
    { action: "start", seconds: 10, revision: 0 },
    1000,
    "Host",
  );
  assert.equal(timerPhase(running, 10999), "running");
  assert.equal(timerPhase(running, 11000), "finished");
  assert.equal(timerRemaining(running, 9999999), 0);
  for (const action of ["pause", "resume", "extend"])
    assert.throws(
      () => changeTimer(running, { action, revision: 1 }, 11000, "Host"),
      (e) => e.status === 409,
    );
});
test("stale commands, invalid transitions and overlong timers are rejected", () => {
  const initial = emptyTimer();
  for (const action of ["pause", "resume", "extend"])
    assert.throws(
      () => changeTimer(initial, { action, revision: 0 }, 0, "Host"),
      (e) => e.status === 409,
    );
  assert.throws(
    () => changeTimer(initial, { action: "reset", revision: 1 }, 0, "Host"),
    (e) => e.status === 409,
  );
  const max = changeTimer(
    initial,
    { action: "start", seconds: 7200, revision: 0 },
    0,
    "Host",
  );
  assert.throws(
    () => changeTimer(max, { action: "extend", revision: 1 }, 0, "Host"),
    (e) => e.status === 409,
  );
  for (const seconds of [9, 7201, 10.5, NaN, Infinity])
    assert.equal(
      timerCommand.safeParse({ action: "start", revision: 0, seconds }).success,
      false,
    );
  assert.equal(
    timerCommand.safeParse({ action: "reset", revision: 0, updatedBy: "Spoof" })
      .success,
    false,
  );
});
test("timer display rounds up partial seconds and supports long workshop durations", () => {
  assert.equal(formatTimer(0), "00:00");
  assert.equal(formatTimer(1), "00:01");
  assert.equal(formatTimer(60001), "01:01");
  assert.equal(formatTimer(7200000), "120:00");
});
