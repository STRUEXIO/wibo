import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import type { Item } from "./model";
import type { Voting } from "./useVoting";
import type { VotingSnapshot } from "../shared/voting.mjs";
import { ballotTargets, type BallotFilter } from "./voting-view";

export function VotingBallot({
  round,
  voting,
  items,
  writable,
  disabled,
  onLocate,
}: {
  round: NonNullable<VotingSnapshot["round"]>;
  voting: Voting;
  items: Item[];
  writable: boolean;
  disabled: boolean;
  onLocate: (item: Item) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BallotFilter>("all");
  const [limit, setLimit] = useState(20);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setLimit(20), [query, filter]);
  const used = round.mine.allocations.reduce(
    (sum, allocation) => sum + allocation.count,
    0,
  );
  const results = ballotTargets(
    round.targets,
    round.mine.allocations,
    query,
    filter,
  );
  const mine = round.mine.allocations.filter((a) => a.count > 0).length;
  return (
    <div className="voting-ballot">
      <label>
        {uiText("Vorschläge durchsuchen")}
        <input
          ref={input}
          type="search"
          maxLength={200}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {writable && (
        <label>
          {uiText("Meine Punkte filtern")}
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as BallotFilter)}
          >
            <option value="all">
              {uiText("Alle Vorschläge (")}{round.targets.length})
            </option>
            <option value="mine">{uiText("Mit meinen Punkten (")}{mine})</option>
            <option value="unused">
              {uiText("Ohne meine Punkte (")}{round.targets.length - mine})
            </option>
          </select>
        </label>
      )}
      <small>
        {uiText("Suche und Filter verändern deine Punkte nicht. Gesucht wird in den beim Start gespeicherten Beschriftungen.")}
      </small>
      <p role="status">
        {uiText("Angezeigt:")} {Math.min(limit, results.length)} / {results.length} ·{" "}
        {round.targets.length} {uiText("Vorschläge insgesamt")}
      </p>
      {(query || filter !== "all") && (
        <button
          onClick={() => {
            setQuery("");
            setFilter("all");
          }}
        >
          {uiText("Vorschlagsfilter zurücksetzen")}
        </button>
      )}
      <ol className="voting-options" aria-label={uiText("Vorschläge zur Abstimmung")}>
        {results.slice(0, limit).map((target) => {
          const item = items.find(
            (item) => item.id === target.id && !item.isDeleted,
          );
          const count =
            round.mine.allocations.find((a) => a.objectId === target.id)
              ?.count || 0;
          async function vote(delta: number) {
            // Keep keyboard focus reachable when the chosen filter removes this row.
            if (
              (filter === "mine" && delta === -1 && count === 1) ||
              (filter === "unused" && delta === 1)
            )
              input.current?.focus();
            await voting.vote(target.id, delta);
          }
          return (
            <li key={target.id}>
              <strong>{target.label}</strong>
              <button disabled={!item} onClick={() => item && onLocate(item)}>
                {item
                  ? uiText("Objekt anzeigen")
                  : uiText("Objekt entfernt · Beschriftung bleibt")}
              </button>
              {writable && (
                <div className="voting-counter">
                  <button
                    aria-label={uiText("Punkt entfernen: {0}", target.label)}
                    disabled={disabled || count === 0}
                    onClick={() => void vote(-1)}
                  >
                    −
                  </button>
                  <output aria-label={uiText("Deine Punkte: {0}", target.label)}>
                    {count}
                  </output>
                  <button
                    aria-label={uiText("Punkt vergeben: {0}", target.label)}
                    disabled={
                      disabled ||
                      used >= round.budget ||
                      count >= round.perObject
                    }
                    onClick={() => void vote(1)}
                  >
                    +
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {!results.length && (
        <p>{uiText("Keine passenden Vorschläge. Suche oder Filter ändern.")}</p>
      )}
      {results.length > limit && (
        <button onClick={() => setLimit((value) => value + 20)}>
          {uiText("Weitere Vorschläge anzeigen")}
        </button>
      )}
    </div>
  );
}
