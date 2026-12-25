import test from "node:test";
import assert from "node:assert/strict";
import { settingsChanges, acceptSettingsSave } from "../src/settings-draft.ts";
import { workspaceHistory } from "../src/workspace-history.ts";

const saved = {
  appearance: {
    name: "WiBo",
    logo: "",
    primary: "#285c4e",
    accent: "#dfe8d8",
    theme: "system",
  },
  smtp: {
    enabled: false,
    host: "",
    port: 587,
    security: "starttls",
    user: "",
    from: "",
    fromName: "",
    hasPassword: true,
  },
  revision: 4,
};
test("draft detection includes both forms and secret intent but not the shared revision", () => {
  const draft = structuredClone(saved);
  draft.revision++;
  assert.deepEqual(settingsChanges(draft, saved), {
    appearance: false,
    smtp: false,
  });
  draft.appearance.name = "Team";
  draft.smtp.host = "mail.invalid";
  assert.deepEqual(settingsChanges(draft, saved), {
    appearance: true,
    smtp: true,
  });
  assert.equal(settingsChanges(saved, saved, "new-secret").smtp, true);
  assert.equal(settingsChanges(saved, saved, "", true).smtp, true);
  const noPassword = { ...saved, smtp: { ...saved.smtp, hasPassword: false } };
  assert.equal(settingsChanges(noPassword, noPassword, "", true).smtp, false);
  assert.deepEqual(settingsChanges(undefined, undefined), {
    appearance: false,
    smtp: false,
  });
});
test("saving appearance takes normalized server data and preserves the SMTP draft at the new revision", () => {
  const draft = structuredClone(saved);
  draft.appearance.name = " Team ";
  draft.smtp.host = "mail.invalid";
  const response = {
    ...saved,
    appearance: { ...saved.appearance, name: "Team" },
    revision: 5,
  };
  const next = acceptSettingsSave(draft, response, "appearance");
  assert.equal(next.revision, 5);
  assert.equal(next.appearance.name, "Team");
  assert.equal(next.smtp.host, "mail.invalid");
  assert.deepEqual(settingsChanges(next, response), {
    appearance: false,
    smtp: true,
  });
  assert.equal(saved.smtp.host, "");
});
test("saving SMTP preserves an unsaved logo and theme, while replacing only the saved SMTP values", () => {
  const draft = structuredClone(saved);
  draft.appearance.logo = "data:image/png;base64,example";
  draft.appearance.theme = "dark";
  const response = {
    ...saved,
    smtp: { ...saved.smtp, host: "mail.invalid", hasPassword: false },
    revision: 5,
  };
  const next = acceptSettingsSave(draft, response, "smtp");
  assert.equal(next.appearance.logo, draft.appearance.logo);
  assert.equal(next.smtp.hasPassword, false);
  assert.deepEqual(settingsChanges(next, response), {
    appearance: true,
    smtp: false,
  });
});

function historyFixture() {
  const entries = [{ url: "/", state: null }];
  let index = 0,
    blocked = false,
    callback,
    applied = 0;
  const moves = [];
  const history = {
    get state() {
      return entries[index].state;
    },
    replaceState(state, _, url) {
      entries[index] = { state, url };
    },
    pushState(state, _, url) {
      entries.splice(++index, Infinity, { state, url });
    },
    go(delta) {
      moves.push(delta);
    },
  };
  const route = workspaceHistory(
    history,
    () => entries[index].url,
    () => blocked,
    (proceed) => (callback = proceed),
    () => applied++,
  );
  return {
    route,
    moves,
    entries,
    set blocked(value) {
      blocked = value;
    },
    get applied() {
      return applied;
    },
    get url() {
      return entries[index].url;
    },
    get callback() {
      return callback;
    },
    pop(delta) {
      index += delta;
      route.pop();
    },
    flush() {
      this.pop(moves.shift());
    },
  };
}
test("Back is restored before confirmation; cancelling leaves route and history intact; accepting traverses once", () => {
  const f = historyFixture();
  f.route.push("/?board=1");
  f.route.push("/");
  f.blocked = true;
  f.pop(-1);
  assert.equal(f.applied, 0);
  assert.equal(f.callback, undefined);
  assert.deepEqual(f.moves, [1]);
  f.flush();
  assert.equal(f.url, "/");
  assert.equal(f.applied, 0);
  // Cancelling simply does not call the callback; a fresh attempt still works.
  f.pop(-1);
  f.flush();
  f.callback();
  assert.deepEqual(f.moves, [-1]);
  f.flush();
  assert.equal(f.url, "/?board=1");
  assert.equal(f.applied, 1);
  assert.equal(f.entries.length, 3);
});
test("Forward and multi-entry traversal preserve the destination, while stale confirmations do nothing", () => {
  const f = historyFixture();
  f.route.push("/?board=1");
  f.route.push("/");
  f.pop(-2);
  assert.equal(f.applied, 1);
  f.blocked = true;
  f.pop(2);
  f.flush();
  const old = f.callback;
  f.pop(1);
  f.flush();
  old();
  assert.deepEqual(f.moves, []);
  f.callback();
  f.flush();
  assert.equal(f.url, "/?board=1");
  assert.equal(f.applied, 2);
});
test("a new route invalidates an old confirmation and discards the forward branch", () => {
  const f = historyFixture();
  f.route.push("/?board=1");
  f.route.push("/");
  f.blocked = true;
  f.pop(-1);
  f.flush();
  const old = f.callback;
  f.route.push("/?board=2");
  old();
  assert.deepEqual(f.moves, []);
  assert.equal(f.url, "/?board=2");
});
