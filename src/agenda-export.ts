import { uiText } from "../shared/i18n.mjs";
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
    throw new Error(uiText("Maximal 2.000 Abschnitte je Agenda-Export."));
  const schedule = agendaSchedule(frames, startTime);
  if (startTime && !schedule.valid)
    throw new Error(
      uiText("Bitte zuerst eine gültige Startzeit eingeben oder die Uhrzeiten ausblenden."),
    );
  return {
    title,
    capturedAt: now,
    startTime,
    end: schedule.end,
    entries: frames.map((frame, index) => ({
      id: frame.id,
      number: index + 1,
      title: frame.text || uiText("Rahmen"),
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
    value === undefined ? uiText("Offen") : agendaClock(value);
  const total = snapshot.entries.reduce((sum, e) => sum + (e.minutes ?? 0), 0);
  const unplanned = snapshot.entries.filter(
    (e) => e.minutes === undefined,
  ).length;
  let text: string;
  if (options.format === "csv") {
    const rows = [
      [
        "Board",
        uiText("Erfasst (UTC)"),
        uiText("Nummer"),
        uiText("Abschnitt"),
        uiText("Dauer (Minuten)"),
        ...(timed
          ? [uiText("Geplanter Beginn (persönlich)"), uiText("Geplantes Ende (persönlich)")]
          : []),
        ...(options.instructions ? [uiText("Anleitung")] : []),
      ],
      ...snapshot.entries.map((e) => [
        snapshot.title,
        time,
        String(e.number),
        e.title,
        e.minutes === undefined ? uiText("Offen") : String(e.minutes),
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
      uiText("Workshop-Ablauf: {0}", snapshot.title),
      uiText("Erfasst (UTC): {0}", time),
      uiText("Umfang: Alle Abschnitte in Präsentationsreihenfolge"),
      uiText("{0} Abschnitte · {1} Min. geplant{2}", snapshot.entries.length, total, unplanned ? uiText(" · {0} ohne Zeitvorgabe", unplanned) : ""),
      ...(timed
        ? [
            uiText("Persönlicher Zeitplan · Beginn: {0} · Ende: {1}", snapshot.startTime, clock(snapshot.end)),
            uiText("Uhrzeiten ohne Kalenderdatum oder Zeitzonenumrechnung; offene Dauern lassen spätere Zeiten offen."),
          ]
        : []),
      uiText("Grundlage: lokal verfügbarer Boardstand. Kein Protokoll tatsächlich gemessener Zeiten."),
      "",
      ...snapshot.entries.flatMap((e) => [
        `--- ${e.number} · ${e.title} ---`,
        uiText("Dauer: {0}", e.minutes === undefined ? uiText("Offen") : uiText("{0} Minuten", e.minutes)),
        ...(timed ? [uiText("Beginn: {0} · Ende: {1}", clock(e.start), clock(e.end))] : []),
        ...(options.instructions && e.description
          ? [uiText("Anleitung:"), e.description]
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
