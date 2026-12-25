import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
} from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { newDb } from "pg-mem";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { encodeCBOR } from "@levischuck/tiny-cbor";
import { createApp } from "../server/app.mjs";
import { domainAllowed, resolveAccount } from "../server/auth-sso.mjs";

let db, adminDb, schema, runtime, base, origin, provider, issuer;
const setupKey = "sso-test-setup-key-012345";
const codes = new Map();
let nextClaims;

before(async () => {
  if (process.env.WIBO_TEST_DATABASE_URL) {
    adminDb = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
    });
    schema = "wibo_sso_" + randomUUID().replaceAll("-", "");
    await adminDb.query(`CREATE SCHEMA "${schema}"`);
    db = new pg.Pool({
      connectionString: process.env.WIBO_TEST_DATABASE_URL,
      options: `-c search_path=${schema}`,
    });
  } else {
    const memory = newDb();
    memory.public.interceptQueries((sql) =>
      sql.startsWith("LOCK TABLE") ? [] : null,
    );
    db = new (memory.adapters.createPg().Pool)();
  }
  await db.query(
    await readFile(new URL("../server/schema.sql", import.meta.url), "utf8"),
  );

  // Minimal OpenID provider: discovery, JWKS, authorize (auto-approve), token.
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = {
    ...(await exportJWK(publicKey)),
    kid: "k1",
    alg: "RS256",
    use: "sig",
  };
  provider = createServer(async (req, res) => {
    const url = new URL(req.url, issuer);
    const json = (body) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/.well-known/openid-configuration")
      return json({
        issuer,
        authorization_endpoint: issuer + "/authorize",
        token_endpoint: issuer + "/token",
        jwks_uri: issuer + "/jwks",
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: [
          "client_secret_basic",
          "client_secret_post",
        ],
      });
    if (url.pathname === "/jwks") return json({ keys: [jwk] });
    if (url.pathname === "/authorize") {
      const code = randomUUID();
      codes.set(code, {
        nonce: url.searchParams.get("nonce"),
        challenge: url.searchParams.get("code_challenge"),
        claims: nextClaims,
      });
      res.statusCode = 302;
      res.setHeader(
        "location",
        `${url.searchParams.get("redirect_uri")}?code=${code}&state=${url.searchParams.get("state")}&iss=${encodeURIComponent(issuer)}`,
      );
      return res.end();
    }
    if (url.pathname === "/token") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const form = new URLSearchParams(body);
      const entry = codes.get(form.get("code"));
      const verifier = form.get("code_verifier");
      if (
        !entry ||
        createHash("sha256").update(verifier).digest("base64url") !==
          entry.challenge
      ) {
        res.statusCode = 400;
        return json({ error: "invalid_grant" });
      }
      const idToken = await new SignJWT({ ...entry.claims, nonce: entry.nonce })
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .setIssuer(issuer)
        .setAudience("wibo-client")
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
      return json({
        access_token: "at",
        token_type: "Bearer",
        id_token: idToken,
        expires_in: 300,
      });
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise((resolve) => provider.listen(0, "127.0.0.1", resolve));
  issuer = `http://127.0.0.1:${provider.address().port}`;

  // The origin must match the address the client (here: fetch) uses.
  origin = `http://localhost:${await freePort()}`;
  runtime = createApp(db, { origin, setupKey });
  await new Promise((resolve) =>
    runtime.server.listen(Number(new URL(origin).port), "127.0.0.1", resolve),
  );
  base = origin + "/api";
});
after(async () => {
  await runtime.close();
  await new Promise((resolve) => provider.close(resolve));
  await db.end();
  if (adminDb) {
    await adminDb.query(`DROP SCHEMA "${schema}" CASCADE`);
    await adminDb.end();
  }
});
async function freePort() {
  const s = createServer();
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  const port = s.address().port;
  await new Promise((r) => s.close(r));
  return port;
}
function jar() {
  const cookies = new Map();
  return {
    header: () => [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
    store(response) {
      for (const c of response.headers.getSetCookie()) {
        const [pair] = c.split(";");
        const i = pair.indexOf("=");
        const k = pair.slice(0, i),
          v = pair.slice(i + 1);
        if (v) cookies.set(k, v);
        else cookies.delete(k);
      }
    },
  };
}
async function call(client, path, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    redirect: "manual",
    headers: {
      origin,
      "content-type": "application/json",
      cookie: client.header(),
    },
    body: body && JSON.stringify(body),
  });
  client.store(response);
  return {
    status: response.status,
    location: response.headers.get("location"),
    data: await response.json().catch(() => null),
  };
}
async function ssoLogin(claims) {
  nextClaims = claims;
  const browser = jar();
  const start = await call(browser, "/auth/oidc/start");
  assert.equal(start.status, 302);
  const auth = new URL(start.location);
  assert.equal(auth.searchParams.get("code_challenge_method"), "S256");
  const back = await fetch(auth, { redirect: "manual" });
  const callback = new URL(back.headers.get("location"));
  const done = await call(
    browser,
    callback.pathname.replace("/api", "") + callback.search,
  );
  return { browser, done };
}

const admin = jar();
test("administrators configure single sign-on; secrets stay write-only", async () => {
  assert.equal(
    (
      await call(admin, "/setup", "POST", {
        name: "Admin",
        email: "admin@verband.de",
        password: "sso-admin-password",
        key: setupKey,
      })
    ).status,
    200,
  );
  const methods = await call(jar(), "/auth/methods");
  assert.deepEqual(methods.data.oidc, null);
  const initial = (await call(admin, "/admin/auth")).data;
  assert.equal(initial.redirectUri, origin + "/api/auth/oidc/callback");
  const test = await call(admin, "/admin/auth/test", "POST", {
    issuer,
    clientId: "wibo-client",
    clientSecret: "geheim",
  });
  assert.equal(test.data.ok, true);
  assert.equal(test.data.pkce, true);
  const saved = await call(admin, "/admin/auth", "PUT", {
    enabled: true,
    provider: "keycloak",
    label: "Mit Verbandskonto anmelden",
    issuer,
    clientId: "wibo-client",
    clientSecret: "geheim",
    scopes: "openid email profile",
    autoCreate: false,
    allowedDomains: [],
    trustEmail: true,
    hidePassword: true,
    revision: initial.revision,
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.hasSecret, true);
  assert.doesNotMatch(JSON.stringify(saved.data), /geheim/);
  const shown = await call(jar(), "/auth/methods");
  assert.deepEqual(shown.data.oidc, {
    label: "Mit Verbandskonto anmelden",
    provider: "keycloak",
  });
  assert.equal(shown.data.hidePassword, true);
});

test("sign-in links an existing account by verified e-mail and then by identity", async () => {
  const first = await ssoLogin({
    sub: "u-1",
    email: "Admin@Verband.de",
    email_verified: true,
    name: "A",
  });
  assert.equal(first.done.status, 302);
  assert.equal(first.done.location, "/");
  const session = await call(first.browser, "/session");
  assert.equal(session.data.user.email, "admin@verband.de");
  // Same identity, changed e-mail at the provider: still the same account.
  const again = await ssoLogin({
    sub: "u-1",
    email: "neu@verband.de",
    email_verified: true,
  });
  assert.equal(
    (await call(again.browser, "/session")).data.user.email,
    "admin@verband.de",
  );
  const linked = await call(again.browser, "/account/identities");
  assert.equal(linked.data.length, 1);
  assert.equal(linked.data[0].issuer, issuer);
});

test("unknown accounts, unverified addresses and foreign domains are refused", async () => {
  const unknown = await ssoLogin({
    sub: "u-2",
    email: "neu@verband.de",
    email_verified: true,
  });
  assert.equal(unknown.done.location, "/?login_error=no_account");
  const unverified = await ssoLogin({
    sub: "u-3",
    email: "admin@verband.de",
    email_verified: false,
  });
  assert.equal(unverified.done.location, "/?login_error=unverified");
  // A forged state or a replayed callback without the flow cookie is rejected.
  const stray = await call(jar(), "/auth/oidc/callback?code=x&state=y");
  assert.equal(stray.location, "/?login_error=expired");
  // Allow automatic accounts for one domain only.
  const current = (await call(admin, "/admin/auth")).data;
  await call(admin, "/admin/auth", "PUT", {
    ...current.oidc,
    autoCreate: true,
    allowedDomains: ["verband.de"],
    revision: current.revision,
  });
  const created = await ssoLogin({
    sub: "u-4",
    email: "person@verband.de",
    email_verified: true,
    name: "Neue Person",
  });
  assert.equal(created.done.location, "/");
  const user = (await call(created.browser, "/session")).data.user;
  assert.equal(user.name, "Neue Person");
  assert.equal(user.admin, false);
  const foreign = await ssoLogin({
    sub: "u-5",
    email: "x@anderswo.de",
    email_verified: true,
  });
  assert.equal(foreign.done.location, "/?login_error=domain");
  // Accounts without password cannot use password login.
  const pw = await call(jar(), "/login", "POST", {
    email: "person@verband.de",
    password: "!",
  });
  assert.equal(pw.status, 401);
});

test("resolveAccount rules and domain matching", async () => {
  assert.equal(domainAllowed("a@sub.verband.de", ["verband.de"]), true);
  assert.equal(domainAllowed("a@verband.de.evil.com", ["verband.de"]), false);
  assert.equal(domainAllowed("a@x.de", []), true);
  const c = await db.connect();
  try {
    await assert.rejects(
      resolveAccount(
        c,
        { trustEmail: false, autoCreate: true, allowedDomains: [] },
        "iss",
        { sub: "s", email: "a@b.de" },
      ),
      /unverified/,
    );
    await assert.rejects(
      resolveAccount(c, { trustEmail: true }, "iss", { email: "a@b.de" }),
      /Benutzerkennung/,
    );
  } finally {
    c.release();
  }
});

// Software authenticator (ES256, "none" attestation) for passkey tests.
function authenticator() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const jwk = publicKey.export({ format: "jwk" });
  const id = randomBytes(16);
  const rpHash = createHash("sha256").update(new URL(origin).hostname).digest();
  let counter = 0;
  const clientData = (type, challenge) =>
    Buffer.from(
      JSON.stringify({ type, challenge, origin, crossOrigin: false }),
    );
  return {
    id: id.toString("base64url"),
    create(options) {
      const cose = encodeCBOR(
        new Map([
          [1, 2],
          [3, -7],
          [-1, 1],
          [-2, new Uint8Array(Buffer.from(jwk.x, "base64url"))],
          [-3, new Uint8Array(Buffer.from(jwk.y, "base64url"))],
        ]),
      );
      const authData = Buffer.concat([
        rpHash,
        Buffer.from([0x45]),
        Buffer.alloc(4),
        Buffer.alloc(16),
        Buffer.from([0, id.length]),
        id,
        Buffer.from(cose),
      ]);
      const attestation = encodeCBOR(
        new Map([
          ["fmt", "none"],
          ["attStmt", new Map()],
          ["authData", new Uint8Array(authData)],
        ]),
      );
      return {
        id: id.toString("base64url"),
        rawId: id.toString("base64url"),
        type: "public-key",
        clientExtensionResults: {},
        response: {
          clientDataJSON: clientData(
            "webauthn.create",
            options.challenge,
          ).toString("base64url"),
          attestationObject: Buffer.from(attestation).toString("base64url"),
          transports: ["internal"],
        },
      };
    },
    get(options, userHandle) {
      counter++;
      const authData = Buffer.concat([
        rpHash,
        Buffer.from([0x05]),
        Buffer.from([0, 0, 0, counter]),
      ]);
      const data = clientData("webauthn.get", options.challenge);
      const signature = sign(
        "sha256",
        Buffer.concat([authData, createHash("sha256").update(data).digest()]),
        privateKey,
      );
      return {
        id: id.toString("base64url"),
        rawId: id.toString("base64url"),
        type: "public-key",
        clientExtensionResults: {},
        response: {
          clientDataJSON: data.toString("base64url"),
          authenticatorData: authData.toString("base64url"),
          signature: signature.toString("base64url"),
          userHandle: Buffer.from(userHandle).toString("base64url"),
        },
      };
    },
  };
}

test("passkeys register for the signed-in account and sign in without e-mail", async () => {
  const device = authenticator();
  const options = await call(admin, "/account/passkeys/options", "POST", {});
  assert.equal(options.status, 200);
  assert.equal(options.data.authenticatorSelection.residentKey, "required");
  const added = await call(admin, "/account/passkeys", "POST", {
    name: "Laptop",
    response: device.create(options.data),
  });
  assert.equal(added.status, 201);
  // Replaying the same registration (challenge already used) fails.
  const replay = await call(admin, "/account/passkeys", "POST", {
    name: "Nochmal",
    response: device.create(options.data),
  });
  assert.equal(replay.status, 400);
  const list = await call(admin, "/account/passkeys");
  assert.deepEqual(
    list.data.map((p) => p.name),
    ["Laptop"],
  );

  const browser = jar();
  const challenge = await call(browser, "/auth/passkey/options", "POST", {});
  assert.deepEqual(challenge.data.allowCredentials, []);
  const userId = (await call(admin, "/session")).data.user.id;
  const signed = await call(browser, "/auth/passkey", "POST", {
    response: device.get(challenge.data, userId),
  });
  assert.equal(signed.status, 200);
  assert.equal(
    (await call(browser, "/session")).data.user.email,
    "admin@verband.de",
  );

  // A foreign authenticator is not accepted.
  const stranger = authenticator();
  const other = jar();
  const c2 = await call(other, "/auth/passkey/options", "POST", {});
  const refused = await call(other, "/auth/passkey", "POST", {
    response: stranger.get(c2.data, userId),
  });
  assert.equal(refused.status, 401);

  // Removing the passkey prevents further sign-ins with it.
  assert.equal(
    (await call(admin, `/account/passkeys/${device.id}`, "DELETE")).status,
    200,
  );
  const later = jar();
  const c3 = await call(later, "/auth/passkey/options", "POST", {});
  assert.equal(
    (
      await call(later, "/auth/passkey", "POST", {
        response: device.get(c3.data, userId),
      })
    ).status,
    401,
  );
  const audit = (await call(admin, "/admin/audit")).data.entries.map(
    (e) => e.action,
  );
  assert.ok(
    audit.includes("passkey.added") &&
      audit.includes("passkey.removed") &&
      audit.includes("instance.auth"),
  );
});
