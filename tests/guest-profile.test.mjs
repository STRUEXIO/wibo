import { test } from "node:test";
import assert from "node:assert/strict";
import { guestProfiles } from "../server/guest-profile.mjs";
import { secretBox } from "../server/settings.mjs";
const secret = "disposable-profile-test-secret";
function context(cookie = "") {
  const headers = [];
  return {
    req: { headers: { cookie } },
    res: { append: (_, value) => headers.push(value) },
    headers,
  };
}
test("guest profiles survive a new service instance and blank names preserve the random identity", () => {
  const service = guestProfiles(secret, true),
    first = context();
  const profile = service.ensure(first.req, first.res),
    name = service.display(profile);
  assert.match(name, /^Gast [A-Za-z]+ [a-f0-9]{4}$/);
  assert.equal(first.headers.length, 1);
  assert.match(first.headers[0], /HttpOnly/);
  assert.match(first.headers[0], /Secure/);
  assert.match(first.headers[0], /Max-Age=2592000/);
  const next = context(first.headers[0].split(";")[0]);
  assert.deepEqual(guestProfiles(secret, true).read(next.req), profile);
  const named = service.update(next.req, next.res, { name: "  Ada  " });
  assert.equal(named.id, profile.id);
  assert.equal(service.display(named), "Ada");
  const cleared = service.update(next.req, next.res, { name: " " });
  assert.equal(service.display(cleared), name);
  assert.deepEqual(Object.keys(service.publicProfile(cleared)).sort(), [
    "customName",
    "name",
  ]);
});
test("tampered expired or differently encrypted guest profiles cannot supply an identity", () => {
  const service = guestProfiles(secret, false),
    first = context();
  const profile = service.ensure(first.req, first.res);
  assert.equal(
    guestProfiles("other-secret", false).read(
      context(first.headers[0].split(";")[0]).req,
    ),
    null,
  );
  for (const value of [
    "broken",
    "x".repeat(3000),
    secretBox(secret, "guest-profile").seal(
      JSON.stringify({ ...profile, expires: Date.now() - 1 }),
    ),
  ])
    assert.equal(
      service.read(
        context(`wibo_guest_profile=${encodeURIComponent(value)}`).req,
      ),
      null,
    );
  const second = context();
  assert.notEqual(service.ensure(second.req, second.res).id, profile.id);
});
test("guest names reject control characters overlong text and forged identity fields", () => {
  const service = guestProfiles(secret, false);
  for (const input of [
    { name: "a".repeat(61) },
    { name: "Ada\nAdmin" },
    { name: "Ada\u202e" },
    { name: "Ada", id: "forged" },
  ]) {
    const ctx = context();
    assert.throws(() => service.update(ctx.req, ctx.res, input));
    assert.equal(ctx.headers.length, 0);
  }
});
