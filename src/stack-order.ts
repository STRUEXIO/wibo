import { uiText } from "../shared/i18n.mjs";
import { editable } from "./editor.ts";
import { update, type Item } from "./model.ts";

export const stackActions = {
  get forward() { return uiText("Eine Ebene nach vorne"); },
  get backward() { return uiText("Eine Ebene nach hinten"); },
  get front() { return uiText("Ganz nach vorne"); },
  get back() { return uiText("Ganz nach hinten"); },
};
export type StackAction = keyof typeof stackActions;
const limit = 1000000000;
const blocked = () =>
  new Error(
    uiText("Zwischen gesperrten Elementen ist kein freier Ebenenwert verfügbar. Bitte die angrenzenden Elemente in der Ebenenliste entsperren."),
  );

export function arrangeStack(
  scene: Item[],
  ids: string[],
  action: StackAction,
): Item[] {
  if (!Object.hasOwn(stackActions, action))
    throw new Error(uiText("Unbekannte Ebenenaktion."));
  const selected = new Set(ids);
  const before = scene
    .filter((item) => !item.isDeleted)
    .sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.index.localeCompare(b.index));
  if (before.some((item) => selected.has(item.id) && !editable(item)))
    throw new Error(
      uiText("Die Auswahl enthält gesperrte Elemente. Bitte zuerst in der Ebenenliste entsperren."),
    );
  let after = [...before];
  if (action === "front" || action === "back") {
    const chosen = before.filter((item) => selected.has(item.id));
    const rest = before.filter((item) => !selected.has(item.id));
    after = action === "front" ? [...rest, ...chosen] : [...chosen, ...rest];
  } else if (action === "forward") {
    for (let n = after.length - 2; n >= 0; n--)
      if (selected.has(after[n].id) && !selected.has(after[n + 1].id))
        [after[n], after[n + 1]] = [after[n + 1], after[n]];
  } else {
    for (let n = 1; n < after.length; n++)
      if (selected.has(after[n].id) && !selected.has(after[n - 1].id))
        [after[n], after[n - 1]] = [after[n - 1], after[n]];
  }
  if (after.every((item, n) => item.id === before[n].id)) return [];

  // Equal z is valid only when the immutable index already gives the intended order.
  // Fix locked objects as anchors, then find integer ranks inside the schema range.
  // Other unlocked objects may need a new rank, but retain their relative order.
  const sourcePosition = new Map(scene.map((item, n) => [item.id, n]));
  const gap = (left: Item, right: Item) => {
    const comparison = left.index.localeCompare(right.index);
    return comparison > 0 ||
      (comparison === 0 &&
        sourcePosition.get(left.id)! > sourcePosition.get(right.id)!)
      ? 1
      : 0;
  };
  const caps = new Array<number>(after.length);
  for (let n = after.length - 1; n >= 0; n--) {
    const ceiling =
      n === after.length - 1
        ? limit
        : caps[n + 1] - gap(after[n], after[n + 1]);
    if (!editable(after[n])) {
      if ((after[n].z ?? 0) > ceiling) throw blocked();
      caps[n] = after[n].z ?? 0;
    } else caps[n] = ceiling;
  }
  const changes: Item[] = [];
  let previous = -limit;
  for (let n = 0; n < after.length; n++) {
    const item = after[n];
    const floor = n ? previous + gap(after[n - 1], item) : -limit;
    if (floor > caps[n]) throw blocked();
    const preferred = selected.has(item.id)
      ? (before[n].z ?? 0)
      : (item.z ?? 0);
    const z = editable(item)
      ? Math.min(caps[n], Math.max(floor, preferred))
      : (item.z ?? 0);
    if (z < floor) throw blocked();
    if (z !== (item.z ?? 0)) changes.push(update(item, { z }));
    previous = z;
  }
  return changes;
}
