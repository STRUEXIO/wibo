import { uiLocale } from "../shared/i18n.mjs";
import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState } from "react";
import type { Item } from "./model";
import type { Voting } from "./useVoting";
import { VotingResults } from "./VotingResults";
import { VotingBallot } from "./VotingBallot";
import { votingCandidates } from "./voting-view";
export function VotingPanel({
  voting,
  items,
  selected,
  writable,
  connected,
  onLocate,
  boardTitle,
}: {
  voting: Voting;
  items: Item[];
  selected: Item[];
  writable: boolean;
  connected: boolean;
  onLocate: (item: Item) => void;
  boardTitle: string;
}) {
  const searchInput = useRef<HTMLInputElement>(null);
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [candidateLimit, setCandidateLimit] = useState(20);
  const [setup, setSetup] = useState(false),
    [title, setTitle] = useState(uiText("Was hat Priorität?")),
    [budget, setBudget] = useState(5),
    [perObject, setPerObject] = useState(3),
    [search, setSearch] = useState(""),
    [targets, setTargets] = useState<string[]>(() =>
      selected.length
        ? selected.map((i) => i.id)
        : items
            .filter((i) => !i.isDeleted && i.type === "box")
            .slice(0, 100)
            .map((i) => i.id),
    ),
    [confirmClose, setConfirmClose] = useState<string | null>(null);
  const r = voting.state.round,
    disabled = !connected || !voting.loaded || voting.busy,
    used = r?.mine.allocations.reduce((s, a) => s + a.count, 0) || 0;
  const live = items.filter((i) => !i.isDeleted),
    candidates = votingCandidates(items, search, targets, selectedOnly),
    missing = targets.filter((id) => !live.some((item) => item.id === id));
  useEffect(() => setCandidateLimit(20), [search, selectedOnly]);
  const showSetup = (!r || setup) && r?.status !== "open";
  return (
    <div
      className="voting-panel"
      onKeyDown={(e) => {
        if (e.key !== "Escape") e.stopPropagation();
      }}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      {!connected && (
        <p role="status">
          {uiText("Offline · Punkte verteilen ist nach Wiederverbindung möglich.")}
        </p>
      )}
      {!voting.loaded && <p role="status">{uiText("Abstimmung wird geladen …")}</p>}
      {voting.error && (
        <div>
          <p role="alert" className="error">
            {voting.error}
          </p>
          <button disabled={voting.busy || !connected} onClick={voting.retry}>
            {uiText("Aktuellen Stand laden")}
          </button>
        </div>
      )}
      <small>
        {uiText("Mit Workshoprechten kannst du abstimmen und Runden steuern. Alle mit Boardzugriff sehen die Ergebnisse. Gäste zählen pro Browser; angemeldete Personen pro Konto.")}
      </small>
      {showSetup && writable ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await voting.send({
                action: "start",
                id: crypto.randomUUID(),
                revision: voting.state.revision,
                title,
                budget,
                perObject,
                targets,
              })
            ) {
              setSetup(false);
              setConfirmClose(null);
            }
          }}
        >
          <label>
            {uiText("Frage")}
            <input
              value={title}
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </label>
          <div className="voting-limits">
            <label>
              {uiText("Punkte pro Person")}
              <input
                type="number"
                min={1}
                max={20}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
              />
            </label>
            <label>
              {uiText("Pro Objekt höchstens")}
              <input
                type="number"
                min={1}
                max={budget}
                value={perObject}
                onChange={(e) => setPerObject(Number(e.target.value))}
              />
            </label>
          </div>
          <p>
            {uiText("2 bis 100 Objekte wählen. Frage und Objektbeschriftungen bleiben für diese Runde fest.")}
          </p>
          <div className="voting-selection">
            <button
              type="button"
              disabled={selected.length < 2 || selected.length > 100}
              onClick={() => setTargets(selected.map((i) => i.id))}
            >
              {uiText("Auswahl übernehmen (")}{selected.length})
            </button>
            <button
              type="button"
              onClick={() =>
                setTargets(
                  live
                    .filter((i) => i.type === "box")
                    .slice(0, 100)
                    .map((i) => i.id),
                )
              }
            >
              {uiText("Notizzettel übernehmen")}
            </button>
          </div>
          <label>
            {uiText("Objekte suchen")}
            <input
              ref={searchInput}
              type="search"
              maxLength={200}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <strong>{targets.length} {uiText("Objekte ausgewählt")}</strong>
          <label className="voting-selected-only">
            <input
              type="checkbox"
              checked={selectedOnly}
              onChange={(e) => setSelectedOnly(e.target.checked)}
            />
            {uiText("Nur ausgewählte Objekte")}
          </label>
          <p role="status">
            {uiText("Angezeigt:")} {Math.min(candidateLimit, candidates.length)} /{" "}
            {candidates.length} · {live.length} {uiText("verfügbare Objekte")}
          </p>
          <small>
            {uiText("Suche und Filter behalten die gesamte Auswahl bei. Ein Häkchen entfernen wählt nur dieses Objekt ab.")}
          </small>
          {(search || selectedOnly) && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setSelectedOnly(false);
              }}
            >
              {uiText("Objektfilter zurücksetzen")}
            </button>
          )}
          {!!missing.length && (
            <div className="voting-confirm">
              <p>
                {missing.length} {uiText("ausgewählte Objekte wurden entfernt. Bitte die Auswahl vor dem Start bereinigen.")}
              </p>
              <button
                type="button"
                onClick={() =>
                  setTargets((previous) =>
                    previous.filter((id) => !missing.includes(id)),
                  )
                }
              >
                {uiText("Entfernte Objekte aus Auswahl nehmen")}
              </button>
            </div>
          )}
          <div
            className="voting-candidates"
            role="group"
            aria-label={uiText("Abstimmungsobjekte")}
          >
            {candidates.slice(0, candidateLimit).map((item) => (
              <label key={item.id}>
                <input
                  type="checkbox"
                  checked={targets.includes(item.id)}
                  disabled={!targets.includes(item.id) && targets.length >= 100}
                  onChange={(e) => {
                    if (selectedOnly && !e.target.checked)
                      searchInput.current?.focus();
                    setTargets((prev) =>
                      e.target.checked
                        ? [...prev, item.id]
                        : prev.filter((id) => id !== item.id),
                    );
                  }}
                />
                <span>{item.text || item.type}</span>
              </label>
            ))}
          </div>
          {!candidates.length && (
            <p>{uiText("Keine passenden Objekte. Suche oder Filter ändern.")}</p>
          )}
          {candidates.length > candidateLimit && (
            <button
              type="button"
              onClick={() => setCandidateLimit((value) => value + 20)}
            >
              {uiText("Weitere Objekte anzeigen")}
            </button>
          )}
          <button
            className="primary"
            disabled={
              disabled ||
              !title.trim() ||
              targets.length < 2 ||
              targets.length > 100 ||
              targets.some((id) => !live.some((i) => i.id === id)) ||
              !Number.isInteger(budget) ||
              budget < 1 ||
              budget > 20 ||
              !Number.isInteger(perObject) ||
              perObject < 1 ||
              perObject > budget
            }
          >
            {uiText("Abstimmung starten")}
          </button>
          {r && (
            <button type="button" onClick={() => setSetup(false)}>
              {uiText("Zurück zum Ergebnis")}
            </button>
          )}
        </form>
      ) : !r ? (
        <p>
          {uiText("Noch keine Abstimmung. Eine bearbeitende Person kann eine Runde starten.")}
        </p>
      ) : (
        <>
          <h3>{r.title}</h3>
          <p role="status">
            {r.status === "open" ? uiText("Abstimmung läuft") : uiText("Abstimmung beendet")} ·{" "}
            {r.participants} {uiText("Teilnehmer")}
          </p>
          <small>
            {r.budget} {uiText("Punkte pro Person · höchstens")} {r.perObject} {uiText("pro Objekt · gestartet von")} {r.startedBy}
          </small>
          {r.status === "open" ? (
            <>
              <p>
                {uiText("Die Punkte anderer bleiben bis zum Ende verborgen. Jeder Klick wird gespeichert; deine Punkte kannst du bis dahin zurücknehmen.")}
              </p>
              {writable && (
                <strong className="voting-budget" role="status">
                  {r.budget - used} {uiText("von")} {r.budget} {uiText("Punkten übrig")}
                </strong>
              )}
              <VotingBallot
                key={r.id}
                round={r}
                voting={voting}
                items={items}
                writable={writable}
                disabled={disabled}
                onLocate={onLocate}
              />
              {writable &&
                (confirmClose === r.id ? (
                  <div className="voting-confirm">
                    <p>
                      {uiText("Die Runde für alle beenden und die Ergebnisse aufdecken? Danach sind keine Änderungen der Punkte mehr möglich.")}
                    </p>
                    <button
                      className="primary"
                      disabled={disabled}
                      onClick={async () => {
                        if (
                          await voting.send({ action: "close", roundId: r.id })
                        )
                          setConfirmClose(null);
                      }}
                    >
                      {uiText("Jetzt beenden und aufdecken")}
                    </button>
                    <button onClick={() => setConfirmClose(null)}>
                      {uiText("Weiter abstimmen")}
                    </button>
                  </div>
                ) : (
                  <button
                    disabled={disabled}
                    onClick={() => setConfirmClose(r.id)}
                  >
                    {uiText("Abstimmung beenden …")}
                  </button>
                ))}
            </>
          ) : (
            <>
              <VotingResults
                key={r.id}
                round={{ ...r, results: r.results || [] }}
                boardTitle={boardTitle}
                items={items}
                onLocate={onLocate}
              />
              {writable && (
                <button disabled={disabled} onClick={() => setSetup(true)}>
                  {uiText("Neue Runde vorbereiten")}
                </button>
              )}
            </>
          )}
        </>
      )}
      {!!voting.state.history.length && (
        <details>
          <summary>{uiText("Frühere Runden (")}{voting.state.history.length})</summary>
          {voting.state.history.map((h) => (
            <details key={h.id}>
              <summary>
                {h.title} ·{" "}
                {new Date(h.closedAt || h.startedAt).toLocaleDateString(
                  uiLocale(),
                )}
              </summary>
              <p>{h.participants} {uiText("Teilnehmer")}</p>
              <VotingResults
                round={h}
                boardTitle={boardTitle}
                items={items}
                onLocate={onLocate}
              />
            </details>
          ))}
          <small>
            {uiText("Die letzten zehn abgeschlossenen Runden bleiben als Ergebnis erhalten.")}
          </small>
        </details>
      )}
    </div>
  );
}
