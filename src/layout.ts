import { uiText } from "../shared/i18n.mjs";
import { type Item, update } from "./model.ts";
import { bounds, expandGroups, movable, type Box } from "./editor.ts";
import { withFrameContents } from "./frames.ts";
import { isConnector, renderBox } from "./geometry.ts";

export const layoutActions = {
  get left() { return uiText("Linksbündig ausrichten"); },
  get center() { return uiText("Horizontal zentrieren"); },
  get right() { return uiText("Rechtsbündig ausrichten"); },
  get top() { return uiText("Oben ausrichten"); },
  get middle() { return uiText("Vertikal zentrieren"); },
  get bottom() { return uiText("Unten ausrichten"); },
  get horizontal() { return uiText("Gleiche horizontale Abstände"); },
  get vertical() { return uiText("Gleiche vertikale Abstände"); },
};
export type LayoutAction = keyof typeof layoutActions;
type Unit = { items: Item[]; box: Box; key: string };
const follows = (i: Item) => isConnector(i) && (i.startBinding || i.endBinding);

/** Shared group/frame contents join one unit, so no child can move twice. */
export function layoutUnits(scene: Item[], ids: string[]): Unit[] {
  const live = scene.filter((i) => !i.isDeleted);
  const sets: Set<string>[] = [];
  for (const id of new Set(ids)) {
    if (!live.some((i) => i.id === id)) continue;
    let items = expandGroups(live, [id]);
    let size = -1;
    while (size !== items.length) {
      size = items.length;
      items = withFrameContents(
        live,
        expandGroups(
          live,
          items.map((i) => i.id),
        ),
      );
    }
    const unit = new Set(items.map((i) => i.id));
    for (let n = sets.length - 1; n >= 0; n--) {
      if ([...sets[n]].some((key) => unit.has(key))) {
        for (const key of sets[n]) unit.add(key);
        sets.splice(n, 1);
      }
    }
    sets.push(unit);
  }
  return sets.flatMap((ids) => {
    const items = live.filter((i) => ids.has(i.id));
    const shapes = items.filter((i) => !follows(i));
    return shapes.length
      ? [
          {
            items,
            box: bounds(shapes.map((i) => renderBox(i, live))),
            key: [...ids].sort()[0],
          },
        ]
      : [];
  });
}

function layoutIssue(units: Unit[], minimum: number) {
  if (units.length < minimum)
    return uiText("Bitte mindestens {0} unabhängige Objekte oder Gruppen auswählen. Rahmen samt Inhalt zählen als eine Einheit.", minimum);
  if (units.some((unit) => unit.items.some((i) => !movable(i))))
    return uiText("Die Auswahl enthält vollständig gesperrte Elemente. Bitte zuerst entsperren.");
  return undefined;
}

export function layoutAvailability(scene: Item[], ids: string[]) {
  const units = layoutUnits(scene, ids);
  return {
    count: units.length,
    alignReason: layoutIssue(units, 2),
    distributeReason: layoutIssue(units, 3),
  };
}

export function layoutSelection(
  scene: Item[],
  ids: string[],
  action: LayoutAction,
): Item[] {
  if (!Object.hasOwn(layoutActions, action))
    throw new Error(uiText("Unbekannte Ausrichtungsaktion."));
  const units = layoutUnits(scene, ids);
  const distribute = action === "horizontal" || action === "vertical";
  const minimum = distribute ? 3 : 2;
  const issue = layoutIssue(units, minimum);
  if (issue) throw new Error(issue);
  const axis =
    action === "top" ||
    action === "middle" ||
    action === "bottom" ||
    action === "vertical"
      ? "y"
      : "x";
  const size = axis === "x" ? "width" : "height";
  const total = bounds(units.map((unit) => unit.box));
  const ordered = [...units].sort(
    (a, b) => a.box[axis] - b.box[axis] || a.key.localeCompare(b.key),
  );
  const first = ordered[0].box;
  const last = ordered.at(-1)!.box;
  const gap =
    (last[axis] +
      last[size] -
      first[axis] -
      units.reduce((sum, u) => sum + u.box[size], 0)) /
    (units.length - 1);
  if (distribute && gap < -1e-7)
    throw new Error(
      uiText("Zwischen den äußeren Objekten ist zu wenig Platz. Ziehe sie weiter auseinander und verteile erneut."),
    );
  let position = first[axis];
  const changes: Item[] = [];
  for (let n = 0; n < ordered.length; n++) {
    const unit = ordered[n];
    const next = distribute
      ? n === 0 || n === ordered.length - 1
        ? unit.box[axis]
        : position
      : total[axis] +
        (action === "center" || action === "middle"
          ? (total[size] - unit.box[size]) / 2
          : action === "right" || action === "bottom"
            ? total[size] - unit.box[size]
            : 0);
    const delta = next - unit.box[axis];
    if (Math.abs(delta) > 1e-7)
      for (const item of unit.items)
        if (!follows(item))
          changes.push(update(item, { [axis]: item[axis] + delta }));
    position += unit.box[size] + Math.max(0, gap);
  }
  return changes;
}
