import { uiText, uiLocale } from "../shared/i18n.mjs";
import { sceneSchema } from "../shared/scene-schema.mjs";
import { allowedChange } from "./editor.ts";
import { merge, type Item, type Scene } from "./model.ts";
import { reloadBlocker, type RecoveryState } from "./feature-recovery.ts";

export type RecoveryCopy = {
  format: "wibo/tab-recovery";
  version: 1;
  board: string;
  owner: string;
  savedAt: number;
  entries: { before: Item | null; after: Item }[];
};
type StoragePort = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export const recoveryLimit = 2 * 1024 * 1024;
const lifetime = 24 * 60 * 60 * 1000;
const prefix = "wibo:tab-recovery:1:";
export function recoveryKey(owner: string, board: string) {
  return prefix + encodeURIComponent(owner) + ":" + encodeURIComponent(board);
}
// Object property order can change in PostgreSQL JSONB responses.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => JSON.stringify(k) + ":" + canonical(v))
        .join(",") +
      "}"
    );
  return JSON.stringify(value) ?? "null";
}
const equal = (a: Item | null | undefined, b: Item | null | undefined) =>
  canonical(
    a
      ? {
          ...a,
          z: a.z ?? 0,
          lock: a.lock ?? "none",
          groupPath: a.groupPath ?? [],
        }
      : null,
  ) ===
  canonical(
    b
      ? {
          ...b,
          z: b.z ?? 0,
          lock: b.lock ?? "none",
          groupPath: b.groupPath ?? [],
        }
      : null,
  );

export function captureRecovery(
  copy: RecoveryCopy | undefined,
  owner: string,
  board: string,
  current: Scene,
  changes: Item[],
  now = Date.now(),
): RecoveryCopy {
  const previous = new Map(current.elements.map((i) => [i.id, i]));
  const entries = new Map(copy?.entries.map((e) => [e.after.id, e]));
  for (const after of changes) {
    const before =
      entries.get(after.id)?.before ??
      (entries.has(after.id) ? null : (previous.get(after.id) ?? null));
    entries.set(after.id, { before, after });
  }
  return {
    format: "wibo/tab-recovery",
    version: 1,
    owner,
    board,
    savedAt: now,
    entries: [...entries.values()].filter((e) => !equal(e.before, e.after)),
  };
}

/** Remove acknowledged writes; keep only edits made while that request was running. */
export function acknowledgeRecovery(
  copy: RecoveryCopy,
  server: Scene,
  current: Scene,
): RecoveryCopy {
  const confirmed = new Map(server.elements.map((i) => [i.id, i]));
  const local = new Map(current.elements.map((i) => [i.id, i]));
  return {
    ...copy,
    savedAt: Date.now(),
    entries: copy.entries.flatMap((e) => {
      const after = local.get(e.after.id),
        before = confirmed.get(e.after.id) ?? null;
      return !after || equal(before, after) ? [] : [{ before, after }];
    }),
  };
}

export function writeRecovery(storage: StoragePort, copy: RecoveryCopy) {
  const key = recoveryKey(copy.owner, copy.board);
  if (!copy.entries.length) {
    storage.removeItem(key);
    return;
  }
  const raw = JSON.stringify(copy);
  if (new TextEncoder().encode(raw).length > recoveryLimit)
    throw new Error(
      uiText("Die lokale Wiederherstellungskopie ist größer als 2 MB. Bitte den Tab geöffnet lassen."),
    );
  storage.setItem(key, raw);
}

export function readRecovery(
  storage: StoragePort,
  owner: string,
  board: string,
  now = Date.now(),
): RecoveryCopy | undefined {
  const raw = storage.getItem(recoveryKey(owner, board));
  if (!raw) return;
  if (new TextEncoder().encode(raw).length > recoveryLimit)
    throw new Error(uiText("Die lokale Kopie ist zu groß."));
  const value = JSON.parse(raw) as RecoveryCopy;
  if (
    value?.format !== "wibo/tab-recovery" ||
    value.version !== 1 ||
    value.owner !== owner ||
    value.board !== board ||
    !Number.isSafeInteger(value.savedAt) ||
    value.savedAt > now + 60000 ||
    now - value.savedAt > lifetime ||
    !Array.isArray(value.entries) ||
    !value.entries.length ||
    value.entries.length > 10000
  )
    throw new Error(uiText("Die lokale Kopie ist ungültig oder älter als 24 Stunden."));
  const ids = new Set<string>();
  const entries = value.entries.map((entry) => {
    const after = sceneSchema.parse({ elements: [entry.after], files: {} })
      .elements[0];
    const before =
      entry.before === null
        ? null
        : sceneSchema.parse({ elements: [entry.before], files: {} })
            .elements[0];
    if (ids.has(after.id) || (before && before.id !== after.id))
      throw new Error(uiText("Die lokale Kopie enthält widersprüchliche Kennungen."));
    ids.add(after.id);
    return { before, after };
  });
  // Return only the supported envelope, never unvalidated extra fields.
  return {
    format: "wibo/tab-recovery",
    version: 1,
    owner,
    board,
    savedAt: value.savedAt,
    entries,
  };
}

export function planRecovery(copy: RecoveryCopy, current: Scene): Item[] {
  const server = new Map(current.elements.map((i) => [i.id, i]));
  const changes: Item[] = [];
  for (const entry of copy.entries) {
    const item = server.get(entry.after.id);
    if (equal(item, entry.after)) continue; // A reply may have been lost after commit.
    if (!equal(item, entry.before))
      throw new Error(
        uiText("Ein betroffenes Element wurde inzwischen auf dem Server geändert. Die lokale Kopie bleibt erhalten; du kannst ihre Texte sichern."),
      );
    if (
      item &&
      (!allowedChange(item, entry.after) || entry.after.version <= item.version)
    )
      throw new Error(
        uiText("Die lokale Änderung passt nicht mehr zur Sperre oder Version des Elements. Die Kopie bleibt erhalten."),
      );
    changes.push(entry.after);
  }
  if (
    !sceneSchema.safeParse(merge(current, { elements: changes, files: {} }))
      .success
  )
    throw new Error(
      uiText("Die Wiederherstellung würde die Boardgrenzen überschreiten."),
    );
  return changes;
}

export function recoveryText(copy: RecoveryCopy) {
  return [
    uiText("WiBo · Lokale Wiederherstellungskopie"),
    new Date(copy.savedAt).toLocaleString(uiLocale()),
    uiText("Nur Texte betroffener Elemente; keine Bilder, Dateiinhalte oder vollständige Boardsicherung."),
    ...copy.entries.map(
      (e, i) =>
        `\n${i + 1}. ${e.after.type}${e.after.isDeleted ? uiText(" (lokal gelöscht)") : ""}\n${e.after.text}`,
    ),
  ].join("\n");
}

/** Synchronous verification immediately before an explicitly requested reload. */
export function prepareRecoveryReload(
  storage: StoragePort,
  copy: RecoveryCopy | undefined,
  current: Scene,
  state: RecoveryState,
) {
  const blocker = reloadBlocker(state, "");
  if (blocker) throw new Error(blocker);
  if (!state.dirty || !copy?.entries.length)
    throw new Error(
      uiText("Keine ungespeicherten Änderungen mit lokaler Kopie vorhanden."),
    );
  const items = new Map(current.elements.map((i) => [i.id, i]));
  if (copy.entries.some((e) => !equal(items.get(e.after.id), e.after)))
    throw new Error(
      uiText("Die lokale Kopie passt nicht mehr zu allen aktuellen Änderungen. Bitte den Tab geöffnet lassen."),
    );
  writeRecovery(storage, copy);
  const loaded = readRecovery(storage, copy.owner, copy.board);
  if (
    !loaded ||
    loaded.savedAt !== copy.savedAt ||
    loaded.entries.length !== copy.entries.length ||
    loaded.entries.some(
      (e, i) =>
        !equal(e.before, copy.entries[i].before) ||
        !equal(e.after, copy.entries[i].after),
    )
  )
    throw new Error(
      uiText("Die lokale Kopie konnte nicht vollständig geprüft werden. Der Tab bleibt geöffnet."),
    );
}
