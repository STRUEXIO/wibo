import { uiText } from "./i18n.mjs";
import { z } from "zod";
const id = z.string().min(1).max(100);
export const votingCommand = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("start"),
      id: z.uuid(),
      revision: z.number().int().nonnegative(),
      title: z.string().trim().min(1).max(120),
      budget: z.number().int().min(1).max(20),
      perObject: z.number().int().min(1).max(20),
      targets: z.array(id).min(2).max(100),
    })
    .strict(),
  z
    .object({
      action: z.literal("ballot"),
      roundId: z.uuid(),
      version: z.number().int().nonnegative(),
      allocations: z
        .array(
          z
            .object({ objectId: id, count: z.number().int().min(1).max(20) })
            .strict(),
        )
        .max(100),
    })
    .strict(),
  z.object({ action: z.literal("close"), roundId: z.uuid() }).strict(),
]);
export const emptyVoting = () => ({ revision: 0, round: null, history: [] });
const fail = (message, status = 409) => {
  throw Object.assign(new Error(message), { status });
};
function result(round) {
  return {
    id: round.id,
    title: round.title,
    budget: round.budget,
    perObject: round.perObject,
    startedAt: round.startedAt,
    closedAt: round.closedAt,
    startedBy: round.startedBy,
    participants: round.ballots.filter((b) => b.allocations.length).length,
    results: round.targets
      .map((target) => ({
        ...target,
        count: round.ballots.reduce(
          (sum, b) =>
            sum +
            (b.allocations.find((a) => a.objectId === target.id)?.count || 0),
          0,
        ),
      }))
      .sort((a, b) => b.count - a.count),
  };
}
// The only client-facing projection. Ballot identities and other allocations stay server-side.
export function votingSnapshot(state, actor) {
  const r = state.round;
  return {
    revision: state.revision,
    history: state.history,
    round: r
      ? {
          id: r.id,
          title: r.title,
          status: r.status,
          budget: r.budget,
          perObject: r.perObject,
          targets: r.targets,
          startedAt: r.startedAt,
          closedAt: r.closedAt,
          startedBy: r.startedBy,
          participants: r.ballots.filter((b) => b.allocations.length).length,
          mine: r.ballots.find((b) => b.actor === actor)
            ? {
                version: r.ballots.find((b) => b.actor === actor).version,
                allocations: r.ballots.find((b) => b.actor === actor)
                  .allocations,
              }
            : { version: 0, allocations: [] },
          results: r.status === "closed" ? result(r).results : null,
        }
      : null,
  };
}
export function changeVoting(state, input, items, now, actor, name) {
  const c = votingCommand.parse(input);
  if (c.action === "start") {
    if (c.revision !== state.revision)
      fail(
        uiText("Die Abstimmung wurde inzwischen geändert. Bitte den aktuellen Stand prüfen."),
      );
    if (state.round?.status === "open")
      fail(uiText("Bitte zuerst die laufende Abstimmung beenden."));
    if (state.round?.id === c.id || state.history.some((r) => r.id === c.id))
      fail(uiText("Diese Runde wurde bereits angelegt."));
    if (c.perObject > c.budget || new Set(c.targets).size !== c.targets.length)
      fail(uiText("Stimmenlimit oder Objektauswahl prüfen."), 422);
    const targets = c.targets.map((targetId) => {
      const item = items.find((i) => i.id === targetId && !i.isDeleted);
      if (!item)
        fail(
          uiText("Ein ausgewähltes Objekt ist noch nicht gespeichert oder wurde entfernt."),
        );
      return {
        id: item.id,
        label: (item.text.trim() || item.type).slice(0, 200),
      };
    });
    return {
      revision: state.revision + 1,
      history: state.round
        ? [result(state.round), ...state.history].slice(0, 10)
        : state.history,
      round: {
        id: c.id,
        title: c.title,
        status: "open",
        budget: c.budget,
        perObject: c.perObject,
        targets,
        startedAt: now,
        closedAt: null,
        startedBy: name,
        ballots: [],
      },
    };
  }
  const r = state.round;
  if (!r || r.id !== c.roundId)
    fail(uiText("Diese Abstimmungsrunde ist nicht mehr aktuell."));
  if (c.action === "close") {
    if (r.status === "closed") return state;
    return {
      ...state,
      revision: state.revision + 1,
      round: { ...r, status: "closed", closedAt: now },
    };
  }
  if (r.status !== "open") fail(uiText("Die Abstimmung ist bereits beendet."));
  const allocations = [...c.allocations].sort((a, b) =>
    a.objectId.localeCompare(b.objectId),
  );
  if (
    new Set(allocations.map((a) => a.objectId)).size !== allocations.length ||
    allocations.some(
      (a) =>
        !r.targets.some((t) => t.id === a.objectId) || a.count > r.perObject,
    ) ||
    allocations.reduce((s, a) => s + a.count, 0) > r.budget
  )
    fail(uiText("Stimmenbudget, Objektlimit oder Auswahl ungültig."), 422);
  const previous = r.ballots.find((b) => b.actor === actor);
  const version = previous?.version || 0;
  if (c.version !== version) {
    if (
      version === c.version + 1 &&
      previous.allocations.length === allocations.length &&
      allocations.every((a) =>
        previous.allocations.some(
          (p) => p.objectId === a.objectId && p.count === a.count,
        ),
      )
    )
      return state;
    fail(
      uiText("Deine Punkte wurden in einer anderen Ansicht geändert. Bitte den aktuellen Stand prüfen."),
    );
  }
  if (!previous && r.ballots.length >= 500)
    fail(uiText("Maximal 500 Teilnehmer pro Abstimmung."), 422);
  const ballot = { actor, version: version + 1, allocations };
  return {
    ...state,
    revision: state.revision + 1,
    round: {
      ...r,
      ballots: [...r.ballots.filter((b) => b.actor !== actor), ballot],
    },
  };
}
