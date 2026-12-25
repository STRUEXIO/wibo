import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import WebSocket, { WebSocketServer } from "ws";
import {
  liveTransport,
  LIVE_BUFFER_LIMIT,
  LIVE_CLOSE_GRACE_MS,
} from "../server/live-transport.mjs";
import { presenceHub } from "../server/presence.mjs";

class Socket extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  sent = [];
  callbacks = [];
  closed = [];
  terminated = 0;
  send(payload, callback) {
    this.sent.push(payload);
    this.callbacks.push(callback);
  }
  close(code, reason) {
    this.closed.push({ code, reason });
    this.readyState = 2;
  }
  terminate() {
    this.terminated++;
    this.finish();
  }
  finish() {
    this.readyState = 3;
    this.emit("close");
  }
}
function fixture() {
  const timers = new Map();
  let serial = 0;
  const transport = liveTransport({
    schedule(fn, ms) {
      const id = ++serial;
      timers.set(id, { fn, ms });
      return id;
    },
    cancel(id) {
      timers.delete(id);
    },
  });
  return { transport, timers, socket: new Socket() };
}
test("transport sends only to open sockets and ignores closed or connecting peers", () => {
  const { transport, socket } = fixture();
  for (const state of [0, 2, 3]) {
    socket.readyState = state;
    assert.equal(transport.send(socket, "x"), false);
  }
  socket.readyState = 1;
  assert.equal(transport.send(socket, "payload"), true);
  assert.deepEqual(socket.sent, ["payload"]);
  transport.stop();
});
test("buffer watermark closes just the overloaded recipient once without adding payloads", () => {
  const { transport, socket, timers } = fixture();
  const healthy = new Socket();
  socket.bufferedAmount = LIVE_BUFFER_LIMIT;
  assert.equal(transport.send(socket, "at limit"), true);
  socket.bufferedAmount++;
  assert.equal(transport.send(socket, "over limit"), false);
  assert.equal(transport.send(socket, "again"), false);
  assert.deepEqual(socket.sent, ["at limit"]);
  assert.equal(socket.closed[0].code, 1013);
  assert.equal(socket.closed.length, 1);
  assert.equal(timers.size, 1);
  assert.equal(transport.send(healthy, "still live"), true);
  assert.deepEqual(healthy.sent, ["still live"]);
  transport.stop();
});
test("a valid large individual message is preserved; subsequent backlog is refused", () => {
  const { transport, socket } = fixture();
  const large = "😀".repeat(LIVE_BUFFER_LIMIT / 2);
  assert.equal(transport.send(socket, large), true);
  assert.equal(socket.sent[0], large);
  socket.bufferedAmount = Buffer.byteLength(large);
  assert.equal(transport.send(socket, "next"), false);
  assert.equal(socket.closed[0].code, 1013);
  transport.stop();
});
test("asynchronous send errors start only one bounded close", () => {
  const { transport, socket, timers } = fixture();
  transport.send(socket, "x");
  socket.callbacks[0](Error("connection reset"));
  socket.callbacks[0](Error("duplicate callback"));
  assert.equal(socket.closed[0].code, 1011);
  assert.equal(socket.closed.length, 1);
  assert.equal(timers.size, 1);
  transport.stop();
});
test("synchronous send failures cannot break delivery to another peer", () => {
  const { transport, socket } = fixture();
  socket.send = () => {
    throw Error("send failed");
  };
  assert.equal(transport.send(socket, "x"), false);
  assert.equal(socket.closed[0].code, 1011);
  const healthy = new Socket();
  assert.equal(transport.send(healthy, "ok"), true);
  transport.stop();
});
test("completed close removes the deadline and its listener", () => {
  const { transport, socket, timers } = fixture();
  transport.close(socket, 1008);
  assert.equal(socket.listenerCount("close"), 1);
  socket.finish();
  assert.equal(socket.listenerCount("close"), 0);
  assert.equal(timers.size, 0);
  assert.equal(socket.terminated, 0);
  transport.stop();
});
test("a peer that never completes closing is terminated after the grace period", () => {
  const { transport, socket, timers } = fixture();
  transport.close(socket, 1008);
  const timer = [...timers.values()][0];
  assert.equal(timer.ms, LIVE_CLOSE_GRACE_MS);
  timer.fn();
  assert.equal(socket.terminated, 1);
  assert.equal(timers.size, 0);
  assert.equal(socket.listenerCount("close"), 0);
  transport.stop();
});
test("shutdown clears pending deadlines and late send errors cannot recreate them", () => {
  const { transport, socket, timers } = fixture();
  transport.send(socket, "x");
  transport.close(socket);
  transport.stop();
  transport.stop();
  socket.callbacks[0](Error("late error"));
  assert.equal(timers.size, 0);
  assert.equal(socket.listenerCount("close"), 0);
  assert.equal(transport.send(new Socket(), "late message"), false);
});
test("a send error arriving after closure creates no new timer", () => {
  const { transport, socket, timers } = fixture();
  transport.send(socket, "x");
  socket.finish();
  socket.callbacks[0](Error("late error"));
  assert.equal(timers.size, 0);
  transport.stop();
});
test("a close failure terminates immediately and releases its deadline", () => {
  const { transport, socket, timers } = fixture();
  socket.close = () => {
    throw Error("close failed");
  };
  transport.close(socket);
  assert.equal(socket.terminated, 1);
  assert.equal(timers.size, 0);
  transport.stop();
});

async function network(t) {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const transport = liveTransport(),
    sockets = [];
  t.after(async () => {
    transport.stop();
    for (const ws of sockets) ws.terminate();
    for (const ws of server.clients) ws.terminate();
    await new Promise((resolve) => server.close(resolve));
  });
  return {
    transport,
    async pair() {
      const accepted = once(server, "connection");
      const client = new WebSocket(`ws://127.0.0.1:${server.address().port}`);
      sockets.push(client);
      client.on("error", () => {});
      await once(client, "open");
      const [peer] = await accepted;
      peer.on("error", () => {});
      return { client, peer };
    },
  };
}
test(
  "real paused TCP receiver is bounded while a healthy receiver continues",
  { timeout: 10000 },
  async (t) => {
    const { transport, pair } = await network(t);
    const slow = await pair(),
      healthy = await pair();
    slow.client.pause();
    const closed = once(slow.peer, "close");
    const payload = "x".repeat(256 * 1024);
    let accepted = 0;
    while (accepted < 64 && transport.send(slow.peer, payload)) accepted++;
    assert.ok(
      accepted < 64,
      "The receiver must hit the watermark before 16 MiB",
    );
    assert.ok(
      slow.peer.bufferedAmount <=
        LIVE_BUFFER_LIMIT + Buffer.byteLength(payload) + 64,
      "Queue exceeds watermark plus one frame",
    );
    const received = once(healthy.client, "message");
    assert.equal(transport.send(healthy.peer, "unaffected"), true);
    assert.equal((await received)[0].toString(), "unaffected");
    await closed;
    assert.equal(slow.peer.readyState, WebSocket.CLOSED);
    slow.client.resume();
  },
);
test(
  "real large message arrives intact and subsequent delivery remains usable",
  { timeout: 10000 },
  async (t) => {
    const { transport, pair } = await network(t),
      { peer, client } = await pair();
    const payload = "Zürich 😀".repeat(180000);
    assert.ok(Buffer.byteLength(payload) > LIVE_BUFFER_LIMIT);
    let received = once(client, "message");
    assert.equal(transport.send(peer, payload), true);
    assert.equal((await received)[0].toString(), payload);
    received = once(client, "message");
    assert.equal(transport.send(peer, "next"), true);
    assert.equal((await received)[0].toString(), "next");
  },
);
test("stopping presence during authorization prevents late snapshots", async () => {
  const { transport, socket } = fixture();
  socket.boardId = "board";
  socket.req = { access: { role: "viewer" } };
  let authorize, began;
  const started = new Promise((resolve) => (began = resolve));
  const hub = presenceHub(
    { clients: new Set([socket]) },
    () => {
      began();
      return new Promise((resolve) => (authorize = resolve));
    },
    transport,
  );
  hub.connect(socket);
  await started;
  hub.stop();
  authorize({ role: "viewer" });
  await delay(20);
  assert.equal(socket.sent.length, 1); // welcome only
  transport.stop();
});
