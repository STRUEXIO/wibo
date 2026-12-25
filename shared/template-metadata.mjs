import { uiText } from "./i18n.mjs";
import { z } from "zod";
export const templateMetadataInput = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500),
    revision: z.number().int().min(0).max(2147483646),
  })
  .strict();
export const templatePatchInput = z.union([
  templateMetadataInput,
  z
    .object({
      archived: z.boolean(),
      revision: z.number().int().min(0).max(2147483646).optional(),
    })
    .strict(),
]);
export function changeTemplateMetadata(previous, input) {
  const patch = templatePatchInput.parse(input);
  const fail = (message, status) => {
    throw Object.assign(new Error(message), { status });
  };
  if (previous.builtin)
    fail(uiText("Mitgelieferte Vorlagen können nicht geändert werden."), 422);
  const revision = previous.revision ?? 0;
  if (patch.revision !== undefined && patch.revision !== revision)
    fail(
      uiText("Diese Vorlage wurde inzwischen geändert. Bitte den aktuellen Stand laden und erneut prüfen."),
      409,
    );
  const changes =
    "archived" in patch
      ? { archived: patch.archived }
      : { title: patch.title, description: patch.description };
  if (Object.entries(changes).every(([key, value]) => previous[key] === value))
    return previous;
  if (revision >= 2147483647)
    fail(uiText("Das Änderungslimit dieser Vorlage ist erreicht."), 422);
  return { ...previous, ...changes, revision: revision + 1 };
}
