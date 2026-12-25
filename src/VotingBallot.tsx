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
        Vorschläge durchsuchen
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
          Meine Punkte filtern
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as BallotFilter)}
          >
            <option value="all">
              Alle Vorschläge ({round.targets.length})
            </option>
            <option value="mine">Mit meinen Punkten ({mine})</option>
            <option value="unused">
              Ohne meine Punkte ({round.targets.length - mine})
            </option>
          </select>
        </label>
      )}
      <small>
        Suche und Filter verändern deine Punkte nicht. Gesucht wird in den beim
        Start gespeicherten Beschriftungen.
      </small>
      <p role="status">
        Angezeigt: {Math.min(limit, results.length)} / {results.length} ·{" "}
        {round.targets.length} Vorschläge insgesamt
      </p>
      {(query || filter !== "all") && (
        <button
          onClick={() => {
            setQuery("");
            setFilter("all");
          }}
        >
          Vorschlagsfilter zurücksetzen
        </button>
      )}
      <ol className="voting-options" aria-label="Vorschläge zur Abstimmung">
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
                  ? "Objekt anzeigen"
                  : "Objekt entfernt · Beschriftung bleibt"}
              </button>
              {writable && (
                <div className="voting-counter">
                  <button
                    aria-label={`Punkt entfernen: ${target.label}`}
                    disabled={disabled || count === 0}
                    onClick={() => void vote(-1)}
                  >
                    −
                  </button>
                  <output aria-label={`Deine Punkte: ${target.label}`}>
                    {count}
                  </output>
                  <button
                    aria-label={`Punkt vergeben: ${target.label}`}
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
        <p>Keine passenden Vorschläge. Suche oder Filter ändern.</p>
      )}
      {results.length > limit && (
        <button onClick={() => setLimit((value) => value + 20)}>
          Weitere Vorschläge anzeigen
        </button>
      )}
    </div>
  );
}
