import test from "node:test";
import assert from "node:assert/strict";
import {
  agendaSnapshot,
  agendaSignature,
  exportAgenda,
} from "../src/agenda-export.ts";
import { newItem } from "../src/model.ts";
import { csvCell } from "../src/csv.ts";
const frame = (order, text, minutes, description = "") => ({
  ...newItem("frame", order * 500, 0),
  frameOrder: order,
  text,
  frameMinutes: minutes,
  frameDescription: description,
});
const options = { format: "text", instructions: true, times: true };
const now = Date.UTC(2026, 10, 10, 12);

test("agenda captures all live frames in presentation order and ignores content objects", () => {
  const items = [
    frame(2, "Ende", 5),
    frame(0, "Start", 10),
    frame(1, "Ideen", 20),
    { ...frame(3, "Entfernt", 120), isDeleted: true },
    newItem("box", 0, 0),
  ];
  const snapshot = agendaSnapshot("Workshop", items, "09:00", now);
  assert.deepEqual(
    snapshot.entries.map((e) => [e.number, e.title, e.start, e.end]),
    [
      [1, "Start", 540, 550],
      [2, "Ideen", 550, 570],
      [3, "Ende", 570, 575],
    ],
  );
  const output = exportAgenda(snapshot, options);
  assert.equal(output.count, 3);
  assert.match(output.text, /3 Abschnitte · 35 Min. geplant/);
  assert.match(output.text, /Ende: 09:35/);
  assert.ok(!output.text.includes("Entfernt"));
});

test("captured text and instructions remain stable after edits, deletion or reorder", () => {
  const items = [
    frame(0, "Start", 10, "Zeile eins\nZeile zwei"),
    frame(1, "Ende", 5),
  ];
  const snapshot = agendaSnapshot("Workshop", items, "10:00", now);
  const original = exportAgenda(snapshot, options).text;
  items[0].text = "Geändert";
  items[0].frameDescription = "Ersetzt";
  items[0].frameMinutes = 90;
  items[1].isDeleted = true;
  assert.equal(exportAgenda(snapshot, options).text, original);
  assert.match(original, /Zeile eins\nZeile zwei/);
  assert.notEqual(
    agendaSignature(snapshot),
    agendaSignature(agendaSnapshot("Workshop", items, "10:00", now)),
  );
});

test("change detection concerns planning data rather than geometry and capture time", () => {
  const items = [frame(0, "Start", 10, "Gemeinsam")];
  const first = agendaSnapshot("Workshop", items, "09:00", now);
  const same = agendaSnapshot(
    "Workshop",
    [{ ...items[0], x: 500, color: "#fff0ab", version: 9 }],
    "09:00",
    now + 60000,
  );
  assert.equal(agendaSignature(first), agendaSignature(same));
  for (const changed of [
    agendaSnapshot("Anderes Board", items, "09:00", now),
    agendaSnapshot("Workshop", items, "10:00", now),
    agendaSnapshot(
      "Workshop",
      [{ ...items[0], frameDescription: "Neu" }],
      "09:00",
      now,
    ),
  ])
    assert.notEqual(agendaSignature(first), agendaSignature(changed));
});

test("missing times and day boundaries stay explicit in both export formats", () => {
  const snapshot = agendaSnapshot(
    "Nacht",
    [frame(0, "Start", 20), frame(1, "Offen"), frame(2, "Danach", 15)],
    "23:50",
    now,
  );
  const txt = exportAgenda(snapshot, options).text;
  assert.match(txt, /Beginn: 23:50 · Ende: 00:10 \(\+1 Tag\)/);
  assert.match(txt, /Beginn: 00:10 \(\+1 Tag\) · Ende: Offen/);
  assert.match(txt, /Beginn: Offen · Ende: Offen/);
  const csv = exportAgenda(snapshot, { ...options, format: "csv" }).text;
  assert.ok(csv.includes('"00:10 (+1 Tag)";"Offen"'));
  assert.ok(csv.includes('"15";"Offen";"Offen"'));
});

test("optional instructions and personal times are excluded from the complete payload", () => {
  const snapshot = agendaSnapshot(
    "Workshop",
    [frame(0, "Start", 10, "Ausgelassene Anleitung")],
    "09:17",
    now,
  );
  for (const format of ["text", "csv"]) {
    const result = exportAgenda(snapshot, {
      format,
      instructions: false,
      times: false,
    });
    assert.ok(!result.text.includes("Ausgelassene Anleitung"));
    assert.ok(!result.text.includes("09:17"));
    assert.ok(!result.text.includes("Anleitung"));
    assert.ok(result.text.includes("10"));
  }
  const untimed = exportAgenda(
    agendaSnapshot("Workshop", [frame(0, "Start", 10)], "", now),
    { ...options, format: "csv" },
  );
  assert.ok(!untimed.text.includes("Geplanter Beginn"));
});

test("CSV quotes literal multiline text and protects formula-like user values", () => {
  const title = '=HYPERLINK("https://example.invalid")';
  const instruction = '\t@SUM(1;2)\n"Zitat"';
  const snapshot = agendaSnapshot(
    title,
    [frame(0, "+Aufgabe;ä", 10, instruction)],
    "",
    now,
  );
  const result = exportAgenda(snapshot, { ...options, format: "csv" });
  const expected =
    "\uFEFF" +
    [
      [
        "Board",
        "Erfasst (UTC)",
        "Nummer",
        "Abschnitt",
        "Dauer (Minuten)",
        "Anleitung",
      ],
      [
        title,
        new Date(now).toISOString(),
        "1",
        "+Aufgabe;ä",
        "10",
        instruction,
      ],
    ]
      .map((row) => row.map(csvCell).join(";"))
      .join("\r\n") +
    "\r\n";
  assert.equal(result.text, expected);
  assert.ok(result.text.includes('"\'+Aufgabe;ä"'));
  assert.equal(result.mime, "text/csv;charset=utf-8");
  assert.ok(!/[<>:"/\\|?*\u0000-\u001f]/.test(result.name));
});

test("exports retain full instructions beyond the UI preview and cap frame count", () => {
  const items = Array.from({ length: 30 }, (_, i) =>
    frame(i, `Abschnitt ${i + 1}`, 10, "ä".repeat(1000)),
  );
  const output = exportAgenda(agendaSnapshot("Groß", items, "", now), options);
  assert.ok(output.text.length > 30000);
  assert.equal(output.count, 30);
  assert.ok(output.text.includes("--- 30 · Abschnitt 30 ---"));
  assert.throws(
    () =>
      agendaSnapshot(
        "Zu groß",
        Array.from({ length: 2001 }, (_, i) => frame(i, "Abschnitt", 1)),
        "",
        now,
      ),
    /2.000/,
  );
  assert.throws(
    () => agendaSnapshot("Workshop", items, "25:00", now),
    /Startzeit/,
  );
  const empty = exportAgenda(agendaSnapshot("", [], "", now), options);
  assert.equal(empty.count, 0);
  assert.equal(empty.name, "Board - Agenda.txt");
});
