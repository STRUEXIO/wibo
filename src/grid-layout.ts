import { uiText } from "../shared/i18n.mjs";
import { update, type Item } from "./model.ts";
import { bounds, movable, type Box } from "./editor.ts";
import { layoutUnits } from "./layout.ts";
import { isConnector } from "./geometry.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";

export type GridOptions = {
  columns: number;
  gapX: number;
  gapY: number;
  order: "vertical" | "horizontal";
};
export type GridDraft = {
  ids: string[];
  units: ReturnType<typeof layoutUnits>;
  box: Box;
};
const follows = (item: Item) =>
  isConnector(item) && (item.startBinding || item.endBinding);
export function gridDraft(scene: Item[], ids: string[]): GridDraft {
  const selected = [...new Set(ids)];
  if (selected.length > 200)
    throw new Error(
      uiText("Bitte höchstens 200 Elemente einschließlich Gruppen und Rahmeninhalten aufräumen."),
    );
  const units = layoutUnits(scene, selected);
  if (units.length < 2)
    throw new Error(
      uiText("Bitte mindestens zwei unabhängige Objekte, Gruppen oder Rahmen auswählen. Verbundene Linien folgen ihren Zielen."),
    );
  if (units.reduce((sum, unit) => sum + unit.items.length, 0) > 200)
    throw new Error(
      uiText("Bitte höchstens 200 Elemente einschließlich Gruppen und Rahmeninhalten aufräumen."),
    );
  return {
    ids: selected,
    units: structuredClone(units),
    box: bounds(units.map((unit) => unit.box)),
  };
}

/** A grid with variable column widths / row heights; no resizing and no scene mutation. */
export function gridPreview(draft: GridDraft, options: GridOptions) {
  const { columns, gapX, gapY, order } = options;
  if (
    !Number.isInteger(columns) ||
    columns < 1 ||
    columns > Math.min(20, draft.units.length) ||
    ![gapX, gapY].every((n) => Number.isFinite(n) && n >= 0 && n <= 1000) ||
    !["vertical", "horizontal"].includes(order)
  )
    throw new Error(
      uiText("Bitte eine gültige Spaltenzahl (1–20) und Abstände von 0 bis 1.000 Boardpunkten wählen."),
    );
  if (draft.units.some((unit) => unit.items.some((item) => !movable(item))))
    throw new Error(
      uiText("Die Auswahl enthält vollständig gesperrte Elemente. Bitte zuerst entsperren. „Nur verschieben“ ist erlaubt."),
    );
  const axis = order === "vertical" ? "y" : "x",
    secondary = axis === "x" ? "y" : "x";
  const units = [...draft.units].sort(
    (a, b) =>
      a.box[axis] - b.box[axis] ||
      a.box[secondary] - b.box[secondary] ||
      a.key.localeCompare(b.key),
  );
  const widths = Array.from({ length: columns }, (_, col) =>
    Math.max(
      ...units
        .filter((_, i) => i % columns === col)
        .map((unit) => unit.box.width),
    ),
  );
  const rows = Math.ceil(units.length / columns);
  const heights = Array.from({ length: rows }, (_, row) =>
    Math.max(
      ...units
        .slice(row * columns, (row + 1) * columns)
        .map((unit) => unit.box.height),
    ),
  );
  const changes: Item[] = [];
  const placements = units.map((unit, index) => {
    const col = index % columns,
      row = Math.floor(index / columns);
    const x =
      draft.box.x +
      widths.slice(0, col).reduce((a, b) => a + b, 0) +
      col * gapX;
    const y =
      draft.box.y +
      heights.slice(0, row).reduce((a, b) => a + b, 0) +
      row * gapY;
    const dx = x - unit.box.x,
      dy = y - unit.box.y;
    if (Math.abs(dx) > 1e-7 || Math.abs(dy) > 1e-7)
      for (const item of unit.items)
        if (!follows(item))
          changes.push({ ...item, x: item.x + dx, y: item.y + dy });
    return {
      key: unit.key,
      before: unit.box,
      after: { x, y, width: unit.box.width, height: unit.box.height },
      index: index + 1,
    };
  });
  if (!sceneSchema.safeParse({ elements: changes, files: {} }).success)
    throw new Error(
      uiText("Das Raster überschreitet die zulässigen Boardpositionen (±1.000.000). Bitte Abstände oder Auswahl ändern."),
    );
  return {
    changes,
    placements,
    box: bounds(placements.map((p) => p.after)),
    rows,
  };
}

const geometryKeys = [
  "type",
  "x",
  "y",
  "width",
  "height",
  "points",
  "routing",
] as const;
const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const bindingKey = (binding: Item["startBinding"]) =>
  binding ? [binding.id, binding.side] : null;
export function arrangeGrid(
  scene: Item[],
  original: GridDraft,
  options: GridOptions,
): Item[] {
  const current = gridDraft(scene, original.ids);
  const conflict = () =>
    new Error(
      uiText("Die Auswahl, ihre Gruppen, Rahmeninhalte oder Positionen wurden inzwischen geändert. Bitte den Dialog erneut öffnen."),
    );
  const before = new Map(original.units.map((unit) => [unit.key, unit]));
  if (before.size !== current.units.length) throw conflict();
  for (const unit of current.units) {
    const old = before.get(unit.key);
    if (
      !old ||
      !equal(old.box, unit.box) ||
      old.items.length !== unit.items.length
    )
      throw conflict();
    const oldItems = new Map(old.items.map((item) => [item.id, item]));
    for (const item of unit.items) {
      const prior = oldItems.get(item.id);
      if (
        !prior ||
        geometryKeys.some((key) => !equal(item[key], prior[key])) ||
        !equal(item.groupPath ?? [], prior.groupPath ?? []) ||
        !equal(bindingKey(item.startBinding), bindingKey(prior.startBinding)) ||
        !equal(bindingKey(item.endBinding), bindingKey(prior.endBinding)) ||
        (isConnector(item) && item.text !== prior.text)
      )
        throw conflict();
    }
  }
  return gridPreview(current, options).changes.map((item) => update(item, {}));
}
