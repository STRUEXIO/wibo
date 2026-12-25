import { uiText, uiLocale } from "../shared/i18n.mjs";
import { useEffect, useState } from "react";
import type { Item } from "./model";
import type { VotingResult } from "../shared/voting.mjs";
import { rankedResults, votingCsv, type ResultFilter } from "./voting-view";
import { saveBlob } from "./api";

export function VotingResults({
  round,
  boardTitle,
  items,
  onLocate,
}: {
  round: VotingResult;
  boardTitle: string;
  items: Item[];
  onLocate: (item: Item) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ResultFilter>("all");
  const [limit, setLimit] = useState(20);
  const [notice, setNotice] = useState("");
  useEffect(() => setLimit(20), [query, filter]);
  const total = round.results.reduce((sum, row) => sum + row.count, 0);
  const max = Math.max(1, ...round.results.map((row) => row.count));
  const results = rankedResults(round.results, query, filter);
  return (
    <div className="voting-result-view">
      <p>
        {total} {total === 1 ? uiText("Punkt") : uiText("Punkte")} {uiText("insgesamt · Gleichstände haben denselben Rang. Rang und Punktanteil beziehen sich immer auf die ganze Runde.")}
      </p>
      <label>
        {uiText("Ergebnisse durchsuchen")}
        <input
          type="search"
          maxLength={200}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <label>
        {uiText("Ergebnisfilter")}
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as ResultFilter)}
        >
          <option value="all">{uiText("Alle Vorschläge (")}{round.results.length})</option>
          <option value="points">
            {uiText("Mit Punkten (")}{round.results.filter((row) => row.count > 0).length})
          </option>
          <option value="zero">
            {uiText("Ohne Punkte (")}{round.results.filter((row) => row.count === 0).length}
            )
          </option>
        </select>
      </label>
      <p role="status">
        {uiText("Angezeigt:")} {Math.min(limit, results.length)} / {results.length} ·{" "}
        {round.results.length} {uiText("Vorschläge insgesamt")}
      </p>
      {(query || filter !== "all") && (
        <button
          onClick={() => {
            setQuery("");
            setFilter("all");
          }}
        >
          {uiText("Ergebnisfilter zurücksetzen")}
        </button>
      )}
      <ol className="voting-results" aria-label={uiText("Abstimmungsergebnisse")}>
        {results.slice(0, limit).map((row) => {
          const item = items.find(
            (item) => item.id === row.id && !item.isDeleted,
          );
          return (
            <li key={row.id} value={row.rank}>
              <div>
                <strong>
                  {row.rank}. {row.label}
                </strong>
                <b>
                  {row.count} {row.count === 1 ? uiText("Punkt") : uiText("Punkte")}
                </b>
              </div>
              <small>
                {row.share.toLocaleString(uiLocale(), {
                  maximumFractionDigits: 1,
                })}{" "}
                {uiText("% aller vergebenen Punkte")}
              </small>
              <meter
                min={0}
                max={max}
                value={row.count}
                aria-label={uiText("Punkte für {0}", row.label)}
              />
              <button disabled={!item} onClick={() => item && onLocate(item)}>
                {item ? uiText("Objekt anzeigen") : uiText("Objekt entfernt")}
              </button>
            </li>
          );
        })}
      </ol>
      {!results.length && (
        <p>{uiText("Keine passenden Ergebnisse. Suche oder Filter ändern.")}</p>
      )}
      {results.length > limit && (
        <button onClick={() => setLimit((value) => value + 20)}>
          {uiText("Weitere Ergebnisse anzeigen")}
        </button>
      )}
      <button
        disabled={round.closedAt === null}
        onClick={() => {
          try {
            const file = votingCsv(round, boardTitle);
            saveBlob(
              new Blob([file.text], { type: "text/csv;charset=utf-8" }),
              file.name,
            );
            setNotice(uiText("Download gestartet: {0}", file.name));
          } catch {
            setNotice(
              uiText("Das Ergebnis konnte nicht heruntergeladen werden. Bitte erneut versuchen."),
            );
          }
        }}
      >
        {uiText("Gesamtes Ergebnis als CSV")}
      </button>
      <small>
        {uiText("Alle")} {round.results.length} {uiText("Vorschläge einschließlich Nullwerten und der beim Start gespeicherten Beschriftungen. UTF-8, Semikolon, eine Zeile pro Vorschlag; Formelzeichen werden als Text geschützt. Keine Einzelstimmen oder Namen der Abstimmenden.")}
      </small>
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
