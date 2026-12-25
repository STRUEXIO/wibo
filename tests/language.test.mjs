import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { languageMiddleware } from "../server/language.mjs";
import { uiLocale, uiText } from "../shared/i18n.mjs";
import { english } from "../shared/english.mjs";
import { createBuiltinTemplates } from "../shared/templates.mjs";

function run(language, work) {
  return languageMiddleware({acceptsLanguages: () => language}, {
    vary(name) { assert.equal(name,"Accept-Language"); },
    set(name,value) {
      assert.equal(name,"Content-Language");
      assert.equal(value,language || "de");
    }
  },work);
}

test("all formatted messages preserve their arguments and configuration keys", () => {
  const tokens = text => (text.match(/\{\d+\}|WIBO_[A-Z_]+/g) || []).sort();
  for (const [source, target] of Object.entries(english)) {
    assert.ok(target.trim(),source);
    assert.deepEqual(tokens(target),tokens(source),source);
    assert.doesNotMatch(target, /XYZ\s*\d|[äöüß]/i, source);
  }
});

test("every literal translation key resolves", async () => {
  for (const dir of ["src","shared","server"]) {
    for (const name of await readdir(dir)) {
      if (!/\.(tsx?|mjs)$/.test(name)) continue;
      const file = await readFile(dir+"/"+name,"utf8");
      for (const [,key] of file.matchAll(/\buiText\(\s*("(?:[^"\\]|\\.)*")/g))
        assert.ok(Object.hasOwn(english,JSON.parse(key)),name+": "+key);
    }
  }
});

test("concurrent locales stay isolated and interpolation is opaque", async () => {
  await Promise.all(["en","de",false,"en"].map(language => run(language,async () => {
    await new Promise(resolve => setImmediate(resolve));
    const en = language==="en";
    assert.equal(uiLocale(),en?"en-GB":"de-DE");
    assert.equal(uiText("Speichern"),en?"Save":"Speichern");
    assert.equal(uiText("{0} herunterladen","Speichern {1} $&"),en?"Download Speichern {1} $&":"Speichern {1} $& herunterladen");
  })));
  assert.equal(uiLocale(),"de-DE");
});

test("all built-in templates keep their IDs, object types and colors across languages", () => {
  const de = run("de",createBuiltinTemplates);
  const en = run("en",createBuiltinTemplates);
  assert.ok(en.length >= 26);
  const shape = templates => templates.map(t=>[t.id,t.category,t.scene.elements.map(e=>[e.id,e.type,e.color])]);
  assert.deepEqual(shape(en),shape(de));
  assert.equal(en.find(t=>t.id==="builtin:kanban").title,"Task board (Kanban)");
});

test("the English guides link to each screenshot and all local targets exist",async()=>{
  const references = new Set();
  for(const name of ["getting-started.en.md","workspace.en.md"]) {
    const markdown = await readFile("docs/"+name,"utf8");
    for(const [,target] of markdown.matchAll(/\]\(([^)#]+)\)/g)) {
      const file = await readFile("docs/"+target);
      if(target.endsWith(".png")) {
        assert.equal(file.subarray(1,4).toString(),"PNG");
        references.add(target);
      }
    }
  }
  for(const name of await readdir("docs/images/en")) assert.ok(references.has("images/en/"+name),name);
});

test("timeline labels follow language switches and preserve UTC dates", async () => {
  const { slotLabel } = await import("../src/timeline.ts");
  const label = (unit, index = 0) => slotLabel({ start: "2026-11-09", unit, count: 8 }, index);
  run("en", () => {
    assert.equal(uiText("Wochen"), "Weeks");
    assert.equal(label("week"), "Week 46 · 9 Nov");
    assert.equal(label("month", 2), "January 2027");
    assert.deepEqual(Array.from({ length: 7 }, (_, i) => label("day", i).split(" ")[0]),
      ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  });
  run("de", () => assert.equal(label("day", 6), "So 15.11."));
});

test("cached imports use the current language for new boards, permissions and validation", async () => {
  const { newKanban } = await import("../src/kanban.ts");
  const { capabilityLabels } = await import("../shared/permissions.mjs");
  const { fileStem } = await import("../shared/file-names.mjs");
  function check(lang, headings, permission, error) {
    run(lang, () => {
      const board = newKanban({x:0, y:0}, []);
      assert.deepEqual(board.kanbanColumns.map(c => c.title), headings);
      assert.equal(capabilityLabels.workshop, permission);
      assert.equal(fileStem.safeParse("bad/filename").error.issues[0].message, error);
    });
  }
  check("en", ["To do", "In progress", "Done"], "Run workshops", "Invalid file name.");
  check("de", ["Offen", "In Arbeit", "Erledigt"], "Workshops steuern", "Ungültiger Dateiname.");
});
