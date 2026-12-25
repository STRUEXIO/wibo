import { uiText } from "../shared/i18n.mjs";
import type {
  Allocation,
  VotingResult,
  VotingTarget,
} from "../shared/voting.mjs";
import type { Item } from "./model.ts";
import { normalizeSearch } from "./navigation.ts";
import { csvCell } from "./csv.ts";

export type BallotFilter = "all" | "mine" | "unused";
export type ResultFilter = "all" | "points" | "zero";
function matches(label: string, query: string) {
  const text = normalizeSearch(label);
  return normalizeSearch(query.trim())
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}
export function votingCandidates(
  items: Item[],
  query: string,
  selected: string[],
  selectedOnly: boolean,
) {
  const ids = new Set(selected);
  return items.filter(
    (item) =>
      !item.isDeleted &&
      (!selectedOnly || ids.has(item.id)) &&
      matches(item.text || item.type, query),
  );
}
export function ballotTargets(
  targets: VotingTarget[],
  allocations: Allocation[],
  query: string,
  filter: BallotFilter,
) {
  const mine = new Map(allocations.map((a) => [a.objectId, a.count]));
  return targets.filter(
    (target) =>
      matches(target.label, query) &&
      (filter === "all" ||
        (filter === "mine"
          ? (mine.get(target.id) || 0) > 0
          : !mine.get(target.id))),
  );
}
export function rankedResults(
  results: VotingResult["results"],
  query = "",
  filter: ResultFilter = "all",
) {
  const sorted = [...results].sort((a, b) => b.count - a.count);
  const total = sorted.reduce((sum, row) => sum + row.count, 0);
  let rank = 0;
  return sorted
    .map((row, index) => {
      if (!index || sorted[index - 1].count !== row.count) rank = index + 1;
      return { ...row, rank, share: total ? (row.count / total) * 100 : 0 };
    })
    .filter(
      (row) =>
        matches(row.label, query) &&
        (filter === "all" ||
          (filter === "points" ? row.count > 0 : row.count === 0)),
    );
}
/** Accepts a closed aggregate only; never serializes a ballot or actor identity. */
export function votingCsv(round: VotingResult, boardTitle: string) {
  if (round.closedAt === null)
    throw new Error(uiText("Bitte die Abstimmung zuerst beenden."));
  const results = rankedResults(round.results);
  const total = results.reduce((sum, row) => sum + row.count, 0);
  const rows = [
    [
      "Board",
      uiText("Frage"),
      uiText("Runde-ID"),
      uiText("Gestartet (UTC)"),
      uiText("Beendet (UTC)"),
      uiText("Teilnehmer mit Punkten"),
      uiText("Punkte pro Person"),
      uiText("Maximal pro Objekt"),
      uiText("Punkte insgesamt"),
      uiText("Rang"),
      uiText("Objekt-ID"),
      uiText("Beschriftung beim Start"),
      uiText("Punkte"),
      uiText("Anteil an allen Punkten (%)"),
    ],
  ];
  for (const row of results)
    rows.push([
      boardTitle,
      round.title,
      round.id,
      new Date(round.startedAt).toISOString(),
      new Date(round.closedAt).toISOString(),
      String(round.participants),
      String(round.budget),
      String(round.perObject),
      String(total),
      String(row.rank),
      row.id,
      row.label,
      String(row.count),
      row.share.toFixed(2),
    ]);
  const safeTitle =
    round.title
      .replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f]/g, "_")
      .trim()
      .slice(0, 80)
      .replace(/[. ]+$/g, "") || uiText("Abstimmung");
  return {
    text:
      "\ufeff" +
      rows.map((row) => row.map(csvCell).join(";")).join("\r\n") +
      "\r\n",
    name: uiText("WiBo-{0}-Ergebnis-{1}.csv", safeTitle, new Date(round.closedAt).toISOString().slice(0, 10)),
  };
}
