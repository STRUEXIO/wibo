import { uiText } from "../shared/i18n.mjs";
import { update, type Item } from "./model.ts";
import { editable } from "./editor.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";

export type ReplaceSource = Pick<Item, "id" | "type" | "text" | "lock">;
export type ReplaceOptions = {
  search: string;
  replacement: string;
  caseSensitive: boolean;
};
export type ReplaceRow = {
  original: ReplaceSource;
  after: string;
  occurrences: number;
  changed: boolean;
  issue?: string;
};

export function replaceSources(items: Item[], ids?: string[]): ReplaceSource[] {
  const selected = ids && new Set(ids),
    seen = new Set<string>();
  return items
    .filter((item) => {
      if (
        item.isDeleted ||
        item.type === "pen" ||
        seen.has(item.id) ||
        (selected && !selected.has(item.id))
      )
        return false;
      seen.add(item.id);
      return true;
    })
    .map(({ id, type, text, lock }) => ({ id, type, text, lock }));
}

export function replacePreview(
  sources: ReplaceSource[],
  options: ReplaceOptions,
) {
  if (
    typeof options.search !== "string" ||
    !options.search.length ||
    options.search.length > 5000 ||
    typeof options.replacement !== "string" ||
    options.replacement.length > 5000 ||
    typeof options.caseSensitive !== "boolean"
  )
    throw new Error(
      uiText("Bitte einen Suchtext und höchstens 5.000 Zeichen je Feld eingeben."),
    );
  // Escape literal input; replacement callbacks keep $&, $1 etc. literal too.
  const expression = new RegExp(
    options.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    options.caseSensitive ? "gu" : "giu",
  );
  const changedRows: ReplaceRow[] = [],
    unchangedRows: ReplaceRow[] = [];
  let occurrences = 0,
    changes = 0,
    blocked = 0;
  const seen = new Set<string>();
  for (const original of sources) {
    if (original.type === "pen" || seen.has(original.id)) continue;
    seen.add(original.id);
    let count = 0,
      length = original.text.length;
    for (const match of original.text.matchAll(expression)) {
      count++;
      length += options.replacement.length - match[0].length;
    }
    if (!count) continue;
    const tooLong = length > 5000;
    const after = tooLong
      ? ""
      : original.text.replace(expression, () => options.replacement);
    const changed = tooLong || after !== original.text;
    const issue = tooLong
      ? uiText("Der neue Text überschreitet 5.000 Zeichen.")
      : changed && original.lock && original.lock !== "none"
        ? uiText("Element ist gesperrt. Bitte zuerst entsperren.")
        : undefined;
    occurrences += count;
    if (changed) changes++;
    if (issue) blocked++;
    // Keep the UI bounded even for a large board; totals still cover every item.
    const rows = changed ? changedRows : unchangedRows;
    if (rows.length < 200)
      rows.push({ original, after, occurrences: count, changed, issue });
  }
  return {
    rows: [...changedRows, ...unchangedRows].slice(0, 200),
    occurrences,
    changes,
    blocked,
    issue:
      changes > 200
        ? uiText("Höchstens 200 Elemente pro Aktion. Bitte die Auswahl oder den Suchtext eingrenzen.")
        : blocked
          ? uiText("Nicht alle Änderungen sind möglich. Bitte die markierten Elemente prüfen oder den Bereich eingrenzen.")
          : undefined,
  };
}

export function replaceTexts(
  scene: Item[],
  sources: ReplaceSource[],
  options: ReplaceOptions,
): Item[] {
  const preview = replacePreview(sources, options);
  if (preview.issue) throw new Error(preview.issue);
  // Changed rows come first; all fit because the limit was checked above.
  const current = new Map(scene.map((item) => [item.id, item]));
  const patches: { item: Item; text: string }[] = [];
  for (const row of preview.rows) {
    if (!row.changed) continue;
    const source = row.original;
    const item = current.get(source.id);
    if (!item || item.isDeleted || item.type !== source.type || !editable(item))
      throw new Error(
        uiText("Ein betroffenes Element wurde entfernt, geändert oder gesperrt. Bitte den Dialog erneut öffnen."),
      );
    if (item.text !== source.text)
      throw new Error(
        uiText("Ein betroffener Text wurde inzwischen geändert. Bitte den Entwurf prüfen und den Dialog erneut öffnen."),
      );
    patches.push({ item, text: row.after });
  }
  // Validate the whole action before returning any changes; preserve live geometry/style.
  const changes = patches.map(({ item, text }) => update(item, { text }));
  if (!sceneSchema.safeParse({ elements: changes, files: {} }).success)
    throw new Error(uiText("Die neuen Texte konnten nicht übernommen werden."));
  return changes;
}
