import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import net from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { newDb } from "pg-mem";
import sharp from "sharp";
import { createApp } from "../server/app.mjs";
import { secretBox } from "../server/settings.mjs";
let db,
  adminDb,
  schema,
  runtime,
  base,
  owner = {},
  member = {},
  team,
  memberId,
  smtp;
const messages = [],
  sockets = new Set(),
  origin = "http://localhost:5173",
  setupKey = "mail-tests-local-secret-only";
async function request(client, path, method = "GET", body) {
  const res = await fetch(base + "/api" + path, {
    method,
    headers: {
      origin,
      "content-type": "application/json",
      ...(client.cookie ? { cookie: client.cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.headers.get("set-cookie"))
    client.cookie = res.headers.get("set-cookie").split(";")[0];
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}
async function until(fn) {
  for (let n = 0; n < 100; n++) {
    if (fn()) return;
    await delay(25);
  }
  assert.ok(fn(), "Expected local test mail");
}
function decoded(message) {
  return message
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-F]{2})/g, (_, x) => String.fromCharCode(parseInt(x, 16)));
}
async function smtpConfig(patch = {}) {
  const current = (await request(owner, "/admin/settings")).data;
  const { hasPassword, ...values } = current.smtp;
  return request(owner, "/admin/smtp", "PUT", {
    ...values,
    revision: current.revision,
    enabled: true,
    host: "127.0.0.1",
    port: smtp.address().port,
    security: "none",
    from: "test@wibo.local",
    fromName: "WiBo",
    ...patch,
  });
}
before(async () => {
  smtp = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
    let buffer = "",
      data = false,
      body = "";
    socket.write("220 local.test ESMTP\r\n");
    socket.on("data", (raw) => {
      buffer += raw.toString();
      let end;
      while ((end = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (data) {
          if (line === ".") {
            messages.push(body);
            body = "";
            data = false;
            socket.write("250 queued\r\n");
          } else body += line + "\r\n";
        } else if (/^EHLO|^HELO/i.test(line))
          socket.write("250-local.test\r\n250 8BITMIME\r\n");
        else if (/^DATA/i.test(line)) {
          data = true;
          socket.write("354 message\r\n");
        } else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise((resolve) => smtp.listen(0, "127.0.0.1", resolve));
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_mail_" + randomUUID().replaceAll("-", "");
    await adminDb.query(`CREATE SCHEMA "${schema}"`);
    db = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
      options: `-c search_path=${schema}`,
    });
  } else {
    const memory = newDb();
    memory.public.interceptQueries((q) =>
      q.startsWith("LOCK TABLE") ? [] : null,
    );
    db = new (memory.adapters.createPg().Pool)();
  }
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );
  runtime = createApp(db, { origin, setupKey });
  await new Promise((resolve) =>
    runtime.server.listen(0, "127.0.0.1", resolve),
  );
  base = "http://127.0.0.1:" + runtime.server.address().port;
  assert.equal(
    (
      await request(owner, "/setup", "POST", {
        name: "Owner",
        email: "owner@wibo.local",
        password: "local-owner-password",
        key: setupKey,
      })
    ).status,
    200,
  );
  team = (await request(owner, "/teams")).data[0].id;
  memberId = (
    await request(owner, "/users", "POST", {
      name: "Member",
      email: "member@wibo.local",
      password: "local-member-password",
    })
  ).data.id;
  await db.query(
    "INSERT INTO members (team_id,user_id,role) VALUES ($1,$2,'viewer')",
    [team, memberId],
  );
  await request(member, "/login", "POST", {
    email: "member@wibo.local",
    password: "local-member-password",
  });
});
after(async () => {
  await runtime?.close();
  for (const socket of sockets) socket.destroy();
  if (smtp) await new Promise((resolve) => smtp.close(resolve));
  await db?.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});

test("appearance is public but settings and changes require administration", async () => {
  const publicData = await request({}, "/appearance");
  assert.equal(publicData.data.name, "WiBo");
  assert.equal(publicData.data.smtp, undefined);
  assert.equal((await request({}, "/admin/settings")).status, 401);
  assert.equal((await request(member, "/admin/settings")).status, 403);
  assert.equal((await request(member, "/admin/smtp", "PUT", {})).status, 403);
});
test("branding roundtrips with normalized raster logo and rejects stale or active input", async () => {
  const initial = (await request(owner, "/admin/settings")).data;
  const logo = await sharp({
    create: { width: 40, height: 20, channels: 4, background: "#135abc" },
  })
    .png()
    .toBuffer();
  const body = {
    ...initial.appearance,
    revision: initial.revision,
    name: "Teamraum",
    primary: "#135abc",
    theme: "dark",
    logo: "data:image/png;base64," + logo.toString("base64"),
  };
  const saved = await request(owner, "/admin/appearance", "PUT", body);
  assert.equal(saved.status, 200);
  assert.match(saved.data.appearance.logo, /^data:image\/webp;base64,/);
  assert.equal((await request({}, "/appearance")).data.name, "Teamraum");
  assert.equal(
    (await request(owner, "/admin/appearance", "PUT", body)).status,
    409,
  );
  assert.equal(
    (
      await request(owner, "/admin/appearance", "PUT", {
        ...body,
        revision: saved.data.revision,
        logo: "data:image/svg+xml;base64,AAAA",
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await request(owner, "/admin/appearance", "PUT", {
        ...body,
        primary: "url(https://example.org)",
      })
    ).status,
    400,
  );
});
test("SMTP secrets are authenticated encrypted, redacted and retained on an empty replacement", async () => {
  const saved = await smtpConfig({ password: "smtp-private-secret" });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.smtp.password, undefined);
  assert.equal(saved.data.smtp.hasPassword, true);
  const raw = (await db.query("SELECT smtp FROM instance_settings WHERE id=1"))
    .rows[0].smtp.password;
  assert.ok(!raw.includes("smtp-private-secret"));
  assert.equal(secretBox(setupKey).open(raw), "smtp-private-secret");
  const next = await smtpConfig({ password: "" });
  assert.equal(next.data.smtp.hasPassword, true);
  assert.equal(
    (await db.query("SELECT smtp FROM instance_settings WHERE id=1")).rows[0]
      .smtp.password,
    raw,
  );
  assert.throws(() => secretBox("wrong-secret").open(raw));
  assert.equal(
    (await smtpConfig({ clearPassword: true })).data.smtp.hasPassword,
    false,
  );
});
test("saved SMTP configuration delivers a real test message to a local capture server", async () => {
  const count = messages.length;
  assert.equal(
    (
      await request(owner, "/admin/smtp/test", "POST", {
        to: "capture@wibo.local",
      })
    ).status,
    200,
  );
  assert.equal(messages.length, count + 1);
  assert.match(decoded(messages.at(-1)), /SMTP-Test/);
  assert.equal(
    (
      await request(member, "/admin/smtp/test", "POST", {
        to: "capture@wibo.local",
      })
    ).status,
    403,
  );
});
test("mail sharing uses an existing authorized board guest token and rejects revoked or foreign tokens", async () => {
  const board = (
    await request(owner, `/teams/${team}/boards`, "POST", {
      title: "Mail-Test",
    })
  ).data.id;
  const invite = (
    await request(owner, `/boards/${board}/invites`, "POST", { role: "viewer" })
  ).data;
  const body = { to: "capture@wibo.local", token: invite.token };
  const count = messages.length;
  assert.equal(
    (await request(member, `/boards/${board}/mail`, "POST", body)).status,
    403,
  );
  assert.equal(
    (await request(owner, `/boards/${board}/mail`, "POST", body)).status,
    202,
  );
  await until(() => messages.length > count);
  const message = decoded(messages.at(-1));
  assert.ok(message.includes(`#guest=${invite.token}`));
  assert.ok(message.includes(origin));
  assert.equal(
    (
      await request(owner, `/boards/${board}/mail`, "POST", {
        ...body,
        token: "0".repeat(64),
      })
    ).status,
    422,
  );
  await request(owner, `/boards/${board}/invites/${invite.id}`, "DELETE", {
    revision: invite.revision,
  });
  assert.equal(
    (await request(owner, `/boards/${board}/mail`, "POST", body)).status,
    422,
  );
});
test("password reset sends a hashed expiring one-use token, revokes sessions and changes login", async () => {
  const count = messages.length;
  const known = await request({}, "/password-reset/request", "POST", {
    email: "member@wibo.local",
  });
  const unknown = await request({}, "/password-reset/request", "POST", {
    email: "unknown@wibo.local",
  });
  assert.deepEqual(known, unknown);
  await until(() => messages.length > count);
  const token = decoded(messages.at(-1)).match(/#reset=([a-f0-9]{64})/)[1];
  const rows = (
    await db.query("SELECT * FROM password_resets WHERE user_id=$1", [memberId])
  ).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].token, createHash("sha256").update(token).digest("hex"));
  assert.ok(Number(rows[0].expires) > Date.now());
  const result = await request({}, "/password-reset/complete", "POST", {
    token,
    password: "new-local-password",
  });
  assert.equal(result.status, 200);
  const audit = (await request(owner, "/admin/audit?action=password.reset"))
    .data.entries;
  assert.equal(audit.length, 1);
  assert.equal(audit[0].target_id, memberId);
  assert.deepEqual(audit[0].fields, ["password"]);
  assert.ok(!JSON.stringify(audit).includes(token));
  assert.equal((await request(member, "/account")).status, 401);
  assert.equal(
    (
      await request({}, "/password-reset/complete", "POST", {
        token,
        password: "another-local-password",
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await request({}, "/login", "POST", {
        email: "member@wibo.local",
        password: "local-member-password",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request(member, "/login", "POST", {
        email: "member@wibo.local",
        password: "new-local-password",
      })
    ).status,
    200,
  );
});
test("expired and account-revised reset links cannot change a password", async () => {
  for (const kind of ["expired", "revised"]) {
    const count = messages.length;
    await request({}, "/password-reset/request", "POST", {
      email: "member@wibo.local",
    });
    await until(() => messages.length > count);
    const token = decoded(messages.at(-1)).match(/#reset=([a-f0-9]{64})/)[1];
    if (kind === "expired")
      await db.query("UPDATE password_resets SET expires=1 WHERE user_id=$1", [
        memberId,
      ]);
    else
      await db.query("UPDATE users SET revision=revision+1 WHERE id=$1", [
        memberId,
      ]);
    assert.equal(
      (
        await request({}, "/password-reset/complete", "POST", {
          token,
          password: "disallowed-password",
        })
      ).status,
      422,
    );
  }
});
test(
  "concurrent reset submissions accept exactly one password",
  { skip: !process.env.WIBO_TEST_DATABASE_URL },
  async () => {
    const count = messages.length;
    await request({}, "/password-reset/request", "POST", {
      email: "member@wibo.local",
    });
    await until(() => messages.length > count);
    const token = decoded(messages.at(-1)).match(/#reset=([a-f0-9]{64})/)[1];
    const passwords = ["concurrent-password-one", "concurrent-password-two"];
    const results = await Promise.all(
      passwords.map((password) =>
        request({}, "/password-reset/complete", "POST", { token, password }),
      ),
    );
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 422]);
    const accepted = results.findIndex((result) => result.status === 200);
    assert.equal(
      (
        await request(member, "/login", "POST", {
          email: "member@wibo.local",
          password: passwords[accepted],
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await db.query("SELECT * FROM password_resets WHERE user_id=$1", [
          memberId,
        ])
      ).rows.length,
      0,
    );
  },
);
test("direct TLS does not send a message to a plaintext SMTP relay", async () => {
  const count = messages.length;
  assert.equal((await smtpConfig({ security: "tls" })).status, 200);
  assert.equal(
    (
      await request(owner, "/admin/smtp/test", "POST", {
        to: "capture@wibo.local",
      })
    ).status,
    422,
  );
  assert.equal(messages.length, count);
});
test("STARTTLS never falls back to an unencrypted SMTP relay", async () => {
  const count = messages.length;
  assert.equal((await smtpConfig({ security: "starttls" })).status, 200);
  assert.equal(
    (
      await request(owner, "/admin/smtp/test", "POST", {
        to: "capture@wibo.local",
      })
    ).status,
    422,
  );
  assert.equal(messages.length, count);
});
test("SMTP connection failure is actionable without leaking credentials or server internals", async () => {
  assert.equal(
    (await smtpConfig({ port: 1, password: "never-expose-this" })).status,
    200,
  );
  const failed = await request(owner, "/admin/smtp/test", "POST", {
    to: "capture@wibo.local",
  });
  assert.equal(failed.status, 422);
  assert.match(failed.data.error, /SMTP/);
  assert.ok(!JSON.stringify(failed).includes("never-expose-this"));
});
