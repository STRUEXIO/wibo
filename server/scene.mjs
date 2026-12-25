import { uiText } from "../shared/i18n.mjs";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { textStyleDefaults } from "../shared/text-style.mjs";
import { connectionStyleDefaults } from "../shared/connection-style.mjs";
import { defaultStrokeWidth } from "../shared/stroke-style.mjs";
export { sceneSchema };
/** Only use with the direct result of mergeScene: unchanged objects retain identity. */
export function sceneChanges(current, merged) {
  const before = new Map(current.elements.map((item) => [item.id, item]));
  return {
    elements: merged.elements.filter((item) => before.get(item.id) !== item),
    files: {},
  };
}
export function mergeScene(current, incoming) {
  const map = new Map(current.elements.map((e) => [e.id, e]));
  for (const e of incoming.elements) {
    const old = map.get(e.id);
    if (
      !old ||
      e.version > old.version ||
      (e.version === old.version && e.versionNonce < old.versionNonce)
    ) {
      if (old && !allowedChange(old, e)) {
        const error = new Error(
          uiText("Ein Element wurde zwischenzeitlich gesperrt. Seine unbestätigte Änderung wurde zurückgesetzt; andere Änderungen bleiben erhalten."),
        );
        error.status = 409;
        error.conflictId = e.id;
        throw error;
      }
      map.set(e.id, e);
    }
  }
  const elements = [...map.values()].sort(
    (a, b) =>
      (a.z ?? 0) - (b.z ?? 0) ||
      String(a.index || a.id).localeCompare(String(b.index || b.id)),
  );
  return { elements, files: { ...current.files, ...incoming.files } };
}
export function allowedChange(before, after) {
  const fields = [
    "richText",
    "rotation",
    "type",
    "x",
    "y",
    "width",
    "height",
    "text",
    "fontSize",
    "fontWeight",
    "fontStyle",
    "textAlign",
    "verticalAlign",
    "textColor",
    "color",
    "isDeleted",
    "index",
    "groupPath",
    "lock",
    "z",
    "points",
    "startBinding",
    "endBinding",
    "stroke",
    "strokeWidth",
    "strokeStyle",
    "fillStyle",
    "startMarker",
    "endMarker",
    "routing",
    "assetId",
    "playerMode",
    "crop",
    "link",
    "frameOrder",
    "frameMinutes",
    "frameDescription",
    "kanbanColumns",
    "timeline",
    "tableCells",
    "tableHeader",
    "tableColumnWidths",
    "tableCellColors",
    "mindmapRoot",
    "mindmapParent",
    "mindmapSide",
    "mindmapEdge",
    "mindmapCollapsed",
  ];
  const value = (item, key) =>
    item[key] ??
    (key === "strokeWidth"
      ? defaultStrokeWidth(item)
      : key === "fillStyle"
        ? "solid"
        : undefined) ??
    textStyleDefaults[key] ??
    connectionStyleDefaults[key] ??
    (key === "lock"
      ? "none"
      : key === "groupPath"
        ? []
        : key === "z"
          ? 0
          : undefined);
  const changed = fields.filter(
    (key) =>
      JSON.stringify(value(before, key)) !== JSON.stringify(value(after, key)),
  );
  return (
    !before.lock ||
    before.lock === "none" ||
    changed.every((key) => key === "lock") ||
    (before.lock === "position" &&
      changed.every((key) => key === "x" || key === "y"))
  );
}
