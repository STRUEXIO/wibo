import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID, createHash, createHmac } from "node:crypto";
import { createServer } from "node:http";
import pg from "pg";
import { createApp } from "../server/app.mjs";
import {
  privateAddress,
  ipv6Bytes,
  signature,
  deliver,
} from "../server/webhooks.mjs";
import { guardedPath, tokenGuard } from "../server/api-tokens.mjs";

test("private and internal addresses are recognised", () => {
  for (const a of [
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.1",
    "192.168.1.10",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:10.0.0.1",
  ])
    assert.equal(privateAddress(a), true, a);
  for (const a of ["8.8.8.8", "172.32.0.1", "2a01:4f8::1", "100.128.0.1"])
    assert.equal(privateAddress(a), false, a);
  assert.equal(
    signature("geheim", "{}"),
    "sha256=" + createHmac("sha256", "geheim").update("{}").digest("hex"),
  );
});

test("IPv4 inside IPv6 is judged by its real address bytes, in every notation", () => {
  const host = (u) => new URL(u).hostname.replace(/^\[|\]$/g, "");
  // The URL parser rewrites the dotted form to hex – both must be refused.
  assert.equal(host("http://[::ffff:127.0.0.1]/"), "::ffff:7f00:1");
  for (const a of [
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "0:0:0:0:0:ffff:7f00:1",
    "0000:0000:0000:0000:0000:ffff:127.0.0.1",
    "::FFFF:A00:1",
    "::ffff:a9fe:a9fe", // 169.254.169.254
    "::ffff:c0a8:101", // 192.168.1.1
    "::ffff:0:7f00:1", // translated
    "::127.0.0.1", // compatible
    "::",
    "0:0:0:0:0:0:0:1",
    "64:ff9b::7f00:1", // NAT64
    "64:ff9b:1::1",
    "2002:7f00:1::1", // 6to4 of 127.0.0.1
    "2002:c0a8:101::", // 6to4 of 192.168.1.1
    "2001:0:4136:e378::1", // Teredo
    "2001:db8::1",
    "fec0::1",
    "febf::1",
    "fe80::1%eth0",
    "[::ffff:10.0.0.1]",
    "ff02::1",
    "100::1",
    "192.0.2.1",
    "198.51.100.7",
    "203.0.113.9",
    "255.255.255.255",
    "nicht-ip",
  ])
    assert.equal(privateAddress(a), true, a);
  for (const a of [
    "::ffff:8.8.8.8",
    "::ffff:808:808",
    "64:ff9b::808:808",
    "2002:808:808::1",
    "2606:4700:4700::1111",
    "2a01:4f8::1",
    "1.1.1.1",
  ])
    assert.equal(privateAddress(a), false, a);
  assert.deepEqual(ipv6Bytes("::ffff:127.0.0.1"), ipv6Bytes("::ffff:7f00:1"));
  assert.equal(ipv6Bytes("1:2:3"), undefined);
});

test("API tokens are kept out of administration and account routes in any spelling", () => {
  for (const [path, blocked] of [
    ["/api/admin/api", true],
    ["/api/Admin/api", true],
    ["/api/ADMIN/system?x=1", true],
    ["/api/%61dmin/api", true],
    ["/api//admin/api", true],
    ["/api/Account", true],
    ["/api/account/", true],
    ["/api/users", true],
    ["/api/Users/u1", true],
    ["/api/AUTH/x", true],
    ["/api/Login", true],
    ["/api/%E0%A4%A", true], // undecodable
    ["/api/teams/t1/boards", false],
    ["/api/boards/b1/users", false],
  ]) {
    let status = 0,
      passed = false;
    const res = {
      status(code) {
        status = code;
        return { json: () => {} };
      },
    };
    tokenGuard(
      {
        headers: { authorization: `Bearer wibo_pat_${"a".repeat(43)}` },
        apiToken: { id: "t", scope: "write" },
        method: "GET",
        originalUrl: path,
      },
      res,
      () => (passed = true),
    );
    assert.equal(passed, !blocked, path);
    if (blocked) assert.equal(status, 403, path);
  }
  assert.equal(guardedPath("/api/%41dmin"), "/api/admin");
});

test("delivery refuses internal targets unless allowed", async () => {
  const received = [];
  const receiver = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      received.push({ headers: req.headers, body });
      res.writeHead(204).end();
    });
  });
  await new Promise((r) => receiver.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${receiver.address().port}/hook`;
  const blocked = await deliver(url, "{}", {});
  assert.equal(blocked.ok, false);
  // IPv4-mapped IPv6 literal, which the URL parser normalizes to hex.
  const mapped = await deliver(
    `http://[::ffff:127.0.0.1]:${receiver.address().port}/hook`,
    "{}",
    {},
  );
  assert.deepEqual(mapped, {
    ok: false,
    error: "Interne Adresse nicht erlaubt",
  });
  const viaName = await deliver(
    `http://localhost:${receiver.address().port}/hook`,
    "{}",
    {},
  );
  assert.equal(viaName.ok, false);
  const allowed = await deliver(
    url,
    '{"a":1}',
    { "x-test": "1" },
    {
      allowPrivate: true,
    },
  );
  assert.deepEqual(allowed, { ok: true, status: 204 });
  assert.equal(received[0].body, '{"a":1}');
  await new Promise((r) => receiver.close(r));
});

const url = process.env.WIBO_TEST_DATABASE_URL;
const origin = "http://localhost:5173";
let admin, db, schema, runtime, base, receiver, hookUrl;
const cookies = {};
const received = [];
const board = randomUUID();

before(async () => {
  if (!url) return;
  admin = new pg.Pool({ connectionString: url });
  schema = "wibo_api_" + randomUUID().replaceAll("-", "");
  await admin.query(`CREATE SCHEMA "${schema}"`);
  db = new pg.Pool({
    connectionString: url,
    options: `-c search_path=${schema}`,
  });
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );
  receiver = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      received.push({ headers: req.headers, body: JSON.parse(body) });
      res.writeHead(req.url === "/fail" ? 500 : 200).end("ok");
    });
  });
  await new Promise((r) => receiver.listen(0, "127.0.0.1", r));
  hookUrl = `http://127.0.0.1:${receiver.address().port}/hook`;
  runtime = createApp(db, {
    origin,
    setupKey: "api-setup-key-0123456789",
    webhookOptions: { allowPrivate: true, autoStart: false, updateDelay: 50 },
  });
  await new Promise((r) => runtime.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${runtime.server.address().port}/api`;
  await db.query(
    "INSERT INTO users (id,email,name,password,admin) VALUES ('u1','a@x.de','Anna','!',true),('u2','b@x.de','Ben','!',false)",
  );
  await db.query("INSERT INTO teams VALUES ('t1','Team Eins')");
  await db.query(
    "INSERT INTO members VALUES ('t1','u1','owner'),('t1','u2','editor')",
  );
  await db.query(
    "INSERT INTO boards (id,team_id,title,scene,updated) VALUES ($1,'t1','Planung','{\"elements\":[],\"files\":{}}',1)",
    [board],
  );
  for (const id of ["u1", "u2"]) {
    const token = randomUUID();
    await db.query("INSERT INTO sessions VALUES ($1,$2,$3)", [
      createHash("sha256").update(token).digest("hex"),
      id,
      Date.now() + 3600000,
    ]);
    cookies[id] = `wibo=${token}`;
  }
});
after(async () => {
  if (!url) return;
  await runtime.close();
  await db.end();
  await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
  await admin.end();
  await new Promise((r) => receiver.close(r));
});
const session = (user, method, path, body) =>
  fetch(base + path, {
    method,
    headers: {
      cookie: cookies[user],
      origin,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
const api = (token, method, path, body) =>
  fetch(base + path, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

test(
  "personal API tokens: read and write scopes, no admin or account access, revocation",
  { skip: !url },
  async () => {
    const created = await session("u2", "POST", "/account/tokens", {
      name: "Skript",
      scope: "read",
      days: 30,
    });
    assert.equal(created.status, 201);
    const read = await created.json();
    assert.match(read.token, /^wibo_pat_/);
    // Reads work without cookies and without an Origin header.
    const boards = await api(read.token, "GET", "/teams/t1/boards");
    assert.equal(boards.status, 200);
    assert.ok((await boards.json()).some((b) => b.id === board));
    // Read tokens cannot write.
    assert.equal(
      (await api(read.token, "PATCH", `/boards/${board}`, { title: "X" }))
        .status,
      403,
    );
    const write = await (
      await session("u2", "POST", "/account/tokens", {
        name: "Sync",
        scope: "write",
        days: null,
      })
    ).json();
    assert.equal(
      (
        await api(write.token, "PATCH", `/boards/${board}`, {
          title: "Planung 2027",
        })
      ).status,
      200,
    );
    // Never: account and administration.
    assert.equal(
      (await api(write.token, "GET", "/account/tokens")).status,
      403,
    );
    assert.equal((await api(write.token, "GET", "/admin/system")).status, 403);
    // Mixed spelling and the user directory, for every role and scope.
    const adminToken = (
      await (
        await session("u1", "POST", "/account/tokens", {
          name: "Admin",
          scope: "write",
          days: 1,
        })
      ).json()
    ).token;
    for (const token of [adminToken, write.token, read.token])
      for (const [method, path] of [
        ["GET", "/Admin/api"],
        ["GET", "/admin/API"],
        ["GET", "/ADMIN/system"],
        ["GET", "/Account"],
        ["GET", "/account/Tokens"],
        ["GET", "/users"],
        ["GET", "/Users"],
        ["POST", "/users"],
        ["PUT", "/users/u2"],
        ["PUT", "/Users/u2"],
        ["GET", "/%61dmin/api"],
      ]) {
        const r = await api(
          token,
          method,
          path,
          method === "GET" ? undefined : {},
        );
        assert.equal(r.status, 403, `${method} ${path}`);
      }
    // An administrator's token works like a normal member token.
    assert.equal(
      (await api(adminToken, "GET", "/teams/t1/boards")).status,
      200,
    );
    // Listing shows no secret, last use is recorded.
    const list = await (await session("u2", "GET", "/account/tokens")).json();
    assert.equal(list.tokens.length, 2);
    assert.ok(list.tokens.every((t) => !("token" in t)));
    assert.ok(list.tokens.find((t) => t.id === read.id).lastUsed);
    // Revoke.
    assert.equal(
      (await session("u2", "DELETE", `/account/tokens/${read.id}`)).status,
      200,
    );
    assert.equal(
      (await api(read.token, "GET", "/teams/t1/boards")).status,
      401,
    );
    assert.equal(
      (await api("wibo_pat_" + "x".repeat(43), "GET", "/teams/t1/boards"))
        .status,
      401,
    );
    // Instance switch.
    assert.equal(
      (await session("u2", "PUT", "/admin/api", { enabled: false })).status,
      403,
    );
    assert.equal(
      (await session("u1", "PUT", "/admin/api", { enabled: false })).status,
      200,
    );
    assert.equal(
      (await api(write.token, "GET", "/teams/t1/boards")).status,
      401,
    );
    assert.equal(
      (
        await session("u2", "POST", "/account/tokens", {
          name: "Neu",
          scope: "read",
          days: 1,
        })
      ).status,
      403,
    );
    await session("u1", "PUT", "/admin/api", { enabled: true });
    // Expired tokens stop working.
    await db.query("UPDATE api_tokens SET expires=1 WHERE id=$1", [write.id]);
    assert.equal(
      (await api(write.token, "GET", "/teams/t1/boards")).status,
      401,
    );
  },
);

test(
  "team webhooks: owners manage them; signed events with retries",
  { skip: !url },
  async () => {
    assert.equal(
      (await session("u2", "GET", "/teams/t1/webhooks")).status,
      403,
    );
    const created = await session("u1", "POST", "/teams/t1/webhooks", {
      url: hookUrl,
      events: [
        "board.created",
        "board.renamed",
        "board.updated",
        "comment.created",
      ],
    });
    assert.equal(created.status, 201);
    const hook = await created.json();
    assert.match(hook.secret, /^whsec_/);
    // Test ping is delivered immediately and signed.
    const ping = await (
      await session("u1", "POST", `/teams/t1/webhooks/${hook.id}/test`)
    ).json();
    assert.equal(ping.ok, true);
    const first = received.at(-1);
    assert.equal(first.body.event, "ping");
    assert.equal(
      first.headers["x-wibo-signature"],
      signature(hook.secret, JSON.stringify(first.body)),
    );
    // Board created and renamed, comment written.
    const created2 = await (
      await session("u2", "POST", "/teams/t1/boards", { title: "Neues Board" })
    ).json();
    await session("u2", "PATCH", `/boards/${created2.id}`, {
      title: "Umbenannt",
    });
    await session("u2", "POST", `/boards/${created2.id}/comments`, {
      action: "create",
      id: randomUUID(),
      objectId: null,
      body: "Gute Idee!",
    });
    await session("u2", "PUT", `/boards/${created2.id}/scene`, {
      elements: [
        {
          id: "n1",
          type: "rectangle",
          x: 0,
          y: 0,
          width: 10,
          height: 10,
          text: "a",
          color: "#fff0ab",
          index: "1",
          version: 1,
          versionNonce: 1,
          isDeleted: false,
        },
      ],
      files: {},
    });
    // Delivery and update debounce are asynchronous; under parallel PostgreSQL
    // tests a fixed 200 ms delay can expire while the worker is still running.
    const deadline = Date.now() + 5000;
    while (
      !received.some((r) => r.body.event === "board.updated") &&
      Date.now() < deadline
    ) {
      await runtime.webhooks.run();
      await new Promise((r) => setTimeout(r, 50));
    }
    const events = received.slice(1).map((r) => r.body.event);
    for (const e of [
      "board.created",
      "board.renamed",
      "comment.created",
      "board.updated",
    ])
      assert.ok(events.includes(e), `${e} in ${events}`);
    const comment = received.find((r) => r.body.event === "comment.created");
    assert.equal(comment.body.data.comment.body, "Gute Idee!");
    assert.equal(comment.body.data.board.id, created2.id);
    assert.equal(comment.body.team.name, "Team Eins");
    // Failing endpoint: delivery stays pending with a retry time.
    await session("u1", "PATCH", `/teams/t1/webhooks/${hook.id}`, {
      url: hookUrl.replace("/hook", "/fail"),
    });
    await session("u2", "POST", "/teams/t1/boards", { title: "Zweites" });
    await new Promise((r) => setTimeout(r, 100));
    await runtime.webhooks.run();
    const failed = (
      await db.query(
        "SELECT * FROM webhook_deliveries WHERE event='board.created' ORDER BY created DESC LIMIT 1",
      )
    ).rows[0];
    assert.equal(failed.status, "pending");
    assert.equal(failed.response_code, 500);
    assert.ok(Number(failed.next_attempt) > Date.now());
    const listed = await (
      await session("u1", "GET", "/teams/t1/webhooks")
    ).json();
    assert.equal(listed.webhooks[0].failures, 1);
    assert.ok(listed.webhooks[0].deliveries.length >= 5);
    // Rotating the secret returns a new one once.
    const rotated = await (
      await session("u1", "PATCH", `/teams/t1/webhooks/${hook.id}`, {
        rotateSecret: true,
      })
    ).json();
    assert.ok(rotated.secret && rotated.secret !== hook.secret);
    assert.equal(
      (await session("u1", "DELETE", `/teams/t1/webhooks/${hook.id}`)).status,
      200,
    );
  },
);
