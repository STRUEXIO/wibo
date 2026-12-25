import type { Item } from "./model.ts";
import { orderedFrames } from "./frame-order.ts";
import { agendaSchedule, agendaClock } from "./agenda-schedule.ts";
import { csvCell } from "./csv.ts";

export function agendaSnapshot(
  title: string,
  items: Item[],
  startTime: string,
  now = Date.now(),
) {
  const frames = orderedFrames(items);
  if (frames.length > 2000)
    throw new Error("Maximal 2.000 Abschnitte je Agenda-Export.");
  const schedule = agendaSchedule(frames, startTime);
  if (startTime && !schedule.valid)
    throw new Error(
      "Bitte zuerst eine gültige Startzeit eingeben oder die Uhrzeiten ausblenden.",
    );
  return {
    title,
    capturedAt: now,
    startTime,
    end: schedule.end,
    entries: frames.map((frame, index) => ({
      id: frame.id,
      number: index + 1,
      title: frame.text || "Rahmen",
      minutes: frame.frameMinutes,
      description: frame.frameDescription || "",
      ...schedule.entries.get(frame.id),
    })),
  };
}
export type AgendaSnapshot = ReturnType<typeof agendaSnapshot>;
export type AgendaExportOptions = {
  format: "text" | "csv";
  instructions: boolean;
  times: boolean;
};

/** Compare only exported planning data, not cursor, geometry or capture time. */
export function agendaSignature(snapshot: AgendaSnapshot) {
  const { capturedAt: _, ...content } = snapshot;
  return JSON.stringify(content);
}

export function exportAgenda(
  snapshot: AgendaSnapshot,
  options: AgendaExportOptions,
) {
  const timed = options.times && !!snapshot.startTime;
  const time = new Date(snapshot.capturedAt).toISOString();
  const clock = (value: number | undefined) =>
    value === undefined ? "Offen" : agendaClock(value);
  const total = snapshot.entries.reduce((sum, e) => sum + (e.minutes ?? 0), 0);
  const unplanned = snapshot.entries.filter(
    (e) => e.minutes === undefined,
  ).length;
  let text: string;
  if (options.format === "csv") {
    const rows = [
      [
        "Board",
        "Erfasst (UTC)",
        "Nummer",
        "Abschnitt",
        "Dauer (Minuten)",
        ...(timed
          ? ["Geplanter Beginn (persönlich)", "Geplantes Ende (persönlich)"]
          : []),
        ...(options.instructions ? ["Anleitung"] : []),
      ],
      ...snapshot.entries.map((e) => [
        snapshot.title,
        time,
        String(e.number),
        e.title,
        e.minutes === undefined ? "Offen" : String(e.minutes),
        ...(timed ? [clock(e.start), clock(e.end)] : []),
        ...(options.instructions ? [e.description] : []),
      ]),
    ];
    text =
      "\uFEFF" +
      rows.map((row) => row.map(csvCell).join(";")).join("\r\n") +
      "\r\n";
  } else {
    text = [
      `Workshop-Ablauf: ${snapshot.title}`,
      `Erfasst (UTC): ${time}`,
      "Umfang: Alle Abschnitte in Präsentationsreihenfolge",
      `${snapshot.entries.length} Abschnitte · ${total} Min. geplant${unplanned ? ` · ${unplanned} ohne Zeitvorgabe` : ""}`,
      ...(timed
        ? [
            `Persönlicher Zeitplan · Beginn: ${snapshot.startTime} · Ende: ${clock(snapshot.end)}`,
            "Uhrzeiten ohne Kalenderdatum oder Zeitzonenumrechnung; offene Dauern lassen spätere Zeiten offen.",
          ]
        : []),
      "Grundlage: lokal verfügbarer Boardstand. Kein Protokoll tatsächlich gemessener Zeiten.",
      "",
      ...snapshot.entries.flatMap((e) => [
        `--- ${e.number} · ${e.title} ---`,
        `Dauer: ${e.minutes === undefined ? "Offen" : `${e.minutes} Minuten`}`,
        ...(timed ? [`Beginn: ${clock(e.start)} · Ende: ${clock(e.end)}`] : []),
        ...(options.instructions && e.description
          ? ["Anleitung:", e.description]
          : []),
        "",
      ]),
    ].join("\n");
  }
  const base =
    snapshot.title
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
      .slice(0, 100)
      .replace(/[. ]+$/, "") || "Board";
  return {
    text,
    count: snapshot.entries.length,
    name: `${base} - Agenda.${options.format === "csv" ? "csv" : "txt"}`,
    mime:
      options.format === "csv"
        ? "text/csv;charset=utf-8"
        : "text/plain;charset=utf-8",
  };
}
