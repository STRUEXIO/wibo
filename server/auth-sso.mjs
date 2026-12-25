import { uiText } from "../shared/i18n.mjs";
import { randomUUID } from "node:crypto";
import { parseCookie, stringifySetCookie } from "cookie";
import * as client from "openid-client";
import { z } from "zod";
import { secretBox } from "./settings.mjs";
import { recordAudit } from "./audit.mjs";

const fail = (message, status = 422) => {
  throw Object.assign(new Error(message), { status });
};
const flowCookie = "wibo_oidc";

export const oidcDefaults = {
  enabled: false,
  provider: "other",
  get label() { return uiText("Mit Single Sign-on anmelden"); },
  issuer: "",
  clientId: "",
  scopes: "openid email profile",
  autoCreate: false,
  allowedDomains: [],
  trustEmail: true,
  hidePassword: false,
};

const settingsInput = z
  .object({
    enabled: z.boolean(),
    provider: z.enum(["entra", "google", "authentik", "keycloak", "other"]),
    label: z.string().trim().min(1).max(60),
    issuer: z
      .string()
      .trim()
      .max(300)
      .refine((v) => v === "" || /^https?:\/\/[^\s?#]+$/.test(v), {
        error: () => uiText("Issuer als Adresse wie https://login.example.org/… angeben."),
      }),
    clientId: z.string().trim().max(300),
    scopes: z
      .string()
      .trim()
      .max(300)
      .refine((v) => v.split(/\s+/).includes("openid"), {
        error: () => uiText("Die Scopes müssen „openid“ enthalten."),
      }),
    autoCreate: z.boolean(),
    allowedDomains: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .regex(
            /^[a-z0-9.-]+\.[a-z]{2,}$/,
            { error: () => uiText("Domain wie „verband.de“ angeben.") },
          ),
      )
      .max(20),
    trustEmail: z.boolean(),
    hidePassword: z.boolean(),
  })
  .strict();

export function domainAllowed(email, domains) {
  if (!domains?.length) return true;
  const domain = String(email).split("@")[1]?.toLowerCase();
  return (
    !!domain && domains.some((d) => domain === d || domain.endsWith("." + d))
  );
}

/**
 * Picks the user for a verified login: known identity → linked account;
 * otherwise an existing account with the same (trusted) e-mail is linked, or a
 * new account is created when the settings allow it.
 */
export async function resolveAccount(
  c,
  settings,
  issuer,
  claims,
  now = Date.now,
) {
  const sub = String(claims.sub || "");
  if (!sub) fail(uiText("Der Anbieter hat keine Benutzerkennung geliefert."), 401);
  const linked = (
    await c.query(
      "SELECT u.* FROM user_identities i JOIN users u ON u.id=i.user_id WHERE i.issuer=$1 AND i.subject=$2",
      [issuer, sub],
    )
  ).rows[0];
  if (linked) return { user: linked, created: false, linked: false };
  const raw =
    claims.email ||
    (/^[^@\s]+@[^@\s]+$/.test(claims.preferred_username || "")
      ? claims.preferred_username
      : "");
  const email = String(raw).trim().toLowerCase();
  if (!email) fail("no_email", 403);
  const trusted =
    claims.email_verified === true ||
    (claims.email_verified === undefined && settings.trustEmail);
  if (!trusted) fail("unverified", 403);
  const link = async (user) => {
    await c.query(
      "INSERT INTO user_identities (issuer,subject,user_id,email,created) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
      [issuer, sub, user.id, email, now()],
    );
  };
  const existing = (
    await c.query("SELECT * FROM users WHERE lower(email)=$1", [email])
  ).rows[0];
  if (existing) {
    await link(existing);
    return { user: existing, created: false, linked: true };
  }
  if (!settings.autoCreate) fail("no_account", 403);
  if (!domainAllowed(email, settings.allowedDomains)) fail("domain", 403);
  const name =
    String(
      claims.name ||
        [claims.given_name, claims.family_name].filter(Boolean).join(" ") ||
        email.split("@")[0],
    )
      .trim()
      .slice(0, 120) || email;
  const user = {
    id: randomUUID(),
    email,
    name,
    // No password: this account signs in through the provider or a passkey.
    password: "!",
    admin: false,
  };
  await c.query(
    "INSERT INTO users (id,email,name,password,admin) VALUES ($1,$2,$3,$4,false)",
    [user.id, email, name, user.password],
  );
  await link(user);
  return {
    user: (await c.query("SELECT * FROM users WHERE id=$1", [user.id])).rows[0],
    created: true,
    linked: true,
  };
}

export function registerSso(
  app,
  { db, needUser, identity, session, origin, setupKey, production, authLimit },
) {
  const box = secretBox(setupKey, "oidc"),
    flow = secretBox(setupKey, "oidc-flow");
  const redirectUri = `${origin}/api/auth/oidc/callback`;
  let cached;
  async function load(c = db) {
    const row = (await c.query("SELECT * FROM auth_settings WHERE id=1"))
      .rows[0];
    return {
      oidc: { ...oidcDefaults, ...(row?.oidc || {}) },
      secret: row?.secret || "",
      revision: row?.revision ?? 0,
    };
  }
  async function discover(settings, secret) {
    const key = JSON.stringify([settings.issuer, settings.clientId, secret]);
    if (cached?.key === key && Date.now() - cached.at < 3600000)
      return cached.config;
    const url = new URL(settings.issuer);
    const config = await client.discovery(
      url,
      settings.clientId,
      secret || undefined,
      undefined,
      url.protocol === "http:"
        ? { execute: [client.allowInsecureRequests] }
        : undefined,
    );
    cached = { key, config, at: Date.now() };
    return config;
  }
  const admin = async (req, res, next) =>
    (await identity(req))?.admin
      ? next()
      : res.status(403).json({ error: uiText("Nur die Administration.") });
  const view = async () => {
    const { oidc, secret, revision } = await load();
    return { oidc, hasSecret: !!secret, revision, redirectUri };
  };

  // Public: what the login page offers.
  app.get("/api/auth/methods", async (req, res) => {
    const { oidc, secret } = await load();
    const ready = oidc.enabled && oidc.issuer && oidc.clientId;
    res.setHeader("Cache-Control", "no-store");
    res.json({
      oidc: ready ? { label: oidc.label, provider: oidc.provider } : null,
      hidePassword: !!(ready && oidc.hidePassword),
      passkeys: true,
      secretMissing: !!(ready && !secret && oidc.provider !== "other"),
    });
  });

  app.get("/api/admin/auth", needUser, admin, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(await view());
  });
  app.put("/api/admin/auth", needUser, admin, async (req, res) => {
    const { revision, clientSecret, clearSecret, ...input } = settingsInput
      .extend({
        revision: z.number().int().nonnegative(),
        clientSecret: z.string().max(500).optional(),
        clearSecret: z.boolean().optional(),
      })
      .parse(req.body);
    const c = await db.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
      const actor = await identity(req, c);
      if (!actor?.admin)
        fail(uiText("Administrationszugriff nicht mehr verfügbar."), 403);
      const current = (
        await c.query("SELECT * FROM auth_settings WHERE id=1 FOR UPDATE")
      ).rows[0];
      if (current.revision !== revision)
        fail(uiText("Einstellungen wurden inzwischen geändert. Bitte neu laden."), 409);
      const secret = clearSecret
        ? ""
        : clientSecret
          ? box.seal(clientSecret)
          : current.secret;
      if (input.enabled && (!input.issuer || !input.clientId))
        fail(uiText("Issuer und Client-ID ergänzen."));
      await c.query(
        "UPDATE auth_settings SET oidc=$1,secret=$2,revision=revision+1 WHERE id=1",
        [JSON.stringify(input), secret],
      );
      const previous = { ...oidcDefaults, ...current.oidc };
      const fields = Object.keys(input)
        .filter((k) => JSON.stringify(input[k]) !== JSON.stringify(previous[k]))
        .map((k) => "sso" + k[0].toUpperCase() + k.slice(1));
      if (secret !== current.secret) fields.push("ssoSecret");
      if (fields.length)
        await recordAudit(c, {
          action: "instance.auth",
          actor,
          target: { id: "instance", name: uiText("Instanz") },
          fields,
        });
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      throw error;
    } finally {
      c.release();
    }
    cached = undefined;
    res.json(await view());
  });
  app.post("/api/admin/auth/test", needUser, admin, async (req, res) => {
    const input = z
      .object({
        issuer: z.string().trim().max(300),
        clientId: z.string().trim().max(300),
        clientSecret: z.string().max(500).optional(),
      })
      .parse(req.body);
    const saved = await load();
    try {
      const config = await discover(
        { issuer: input.issuer, clientId: input.clientId },
        input.clientSecret || box.open(saved.secret),
      );
      const meta = config.serverMetadata();
      res.json({
        ok: true,
        issuer: meta.issuer,
        pkce: (meta.code_challenge_methods_supported || []).includes("S256"),
      });
    } catch (error) {
      res.json({
        ok: false,
        error: uiText("Anmeldedienst nicht erreichbar oder keine OpenID-Konfiguration unter {0}/.well-known/openid-configuration ({1}).", input.issuer, error.code || error.message),
      });
    }
  });

  const back = (res, code) => res.redirect(302, `/?login_error=${code}`);
  app.get("/api/auth/oidc/start", authLimit, async (req, res) => {
    const { oidc, secret } = await load();
    if (!oidc.enabled || !oidc.issuer || !oidc.clientId)
      return back(res, "disabled");
    let config;
    try {
      config = await discover(oidc, box.open(secret));
    } catch {
      return back(res, "provider");
    }
    const verifier = client.randomPKCECodeVerifier(),
      state = client.randomState(),
      nonce = client.randomNonce();
    res.append(
      "Set-Cookie",
      stringifySetCookie({
        name: flowCookie,
        value: flow.seal(
          JSON.stringify({ verifier, state, nonce, at: Date.now() }),
        ),
        path: "/api/auth/oidc",
        httpOnly: true,
        // Lax: the provider returns with a top-level cross-site redirect.
        sameSite: "lax",
        secure: production,
        maxAge: 600,
      }),
    );
    res.redirect(
      302,
      client
        .buildAuthorizationUrl(config, {
          redirect_uri: redirectUri,
          scope: oidc.scopes,
          code_challenge: await client.calculatePKCECodeChallenge(verifier),
          code_challenge_method: "S256",
          state,
          nonce,
        })
        .toString(),
    );
  });
  app.get("/api/auth/oidc/callback", authLimit, async (req, res) => {
    res.append(
      "Set-Cookie",
      stringifySetCookie({
        name: flowCookie,
        value: "",
        path: "/api/auth/oidc",
        maxAge: 0,
      }),
    );
    let pending;
    try {
      pending = JSON.parse(
        flow.open(parseCookie(req.headers.cookie || "")[flowCookie] || ""),
      );
    } catch {
      pending = null;
    }
    if (!pending || Date.now() - pending.at > 600000)
      return back(res, "expired");
    if (req.query.error) return back(res, "denied");
    const { oidc, secret } = await load();
    if (!oidc.enabled) return back(res, "disabled");
    let claims, issuer;
    try {
      const config = await discover(oidc, box.open(secret));
      const tokens = await client.authorizationCodeGrant(
        config,
        new URL(req.originalUrl, origin),
        {
          pkceCodeVerifier: pending.verifier,
          expectedState: pending.state,
          expectedNonce: pending.nonce,
          idTokenExpected: true,
        },
      );
      claims = tokens.claims();
      issuer = config.serverMetadata().issuer;
    } catch (error) {
      console.error(
        uiText("SSO-Anmeldung fehlgeschlagen: {0}", error.code || error.message),
      );
      return back(res, "provider");
    }
    const c = await db.connect();
    let result;
    try {
      await c.query("BEGIN");
      await c.query("SELECT id FROM account_guard WHERE id=1 FOR UPDATE");
      result = await resolveAccount(c, oidc, issuer, claims);
      if (result.user.disabled) fail("disabled", 403);
      if (result.created || result.linked)
        await recordAudit(c, {
          action: result.created ? "user.created" : "user.updated",
          actor: { id: result.user.id, name: result.user.name },
          target: { id: result.user.id, name: result.user.name },
          fields: ["sso"],
        });
      await c.query("COMMIT");
    } catch (error) {
      await c.query("ROLLBACK");
      return back(
        res,
        error.status === 403 || error.status === 401
          ? error.message
          : "provider",
      );
    } finally {
      c.release();
    }
    await session(res, { ...result.user, password: undefined });
    res.redirect(302, "/");
  });

  // Linked sign-in identities of the current user.
  app.get("/api/account/identities", needUser, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(
      (
        await db.query(
          "SELECT issuer,email,created FROM user_identities WHERE user_id=$1 ORDER BY created",
          [req.user.id],
        )
      ).rows.map((r) => ({
        issuer: r.issuer,
        email: r.email,
        created: Number(r.created),
      })),
    );
  });
}
