import { uiText } from "./i18n.mjs";
import { sceneSchema } from "./scene-schema.mjs";
const fail = (message, status = 422) => {
  throw Object.assign(new Error(message), { status });
};
export function versionScene(input) {
  const scene = sceneSchema.parse(input),
    elements = scene.elements.filter((i) => !i.isDeleted);
  if (new Set(elements.map((i) => i.id)).size !== elements.length)
    fail(uiText("Der Stand enthält doppelte Objektkennungen."));
  if (
    new Set(elements.filter((i) => i.assetId).map((i) => i.assetId)).size > 40
  )
    fail(
      uiText("Ein gespeicherter Stand darf höchstens 40 unterschiedliche Dateien enthalten."),
    );
  if (new TextEncoder().encode(JSON.stringify(elements)).length > 12000000)
    fail(uiText("Die Objekte dieses Stands überschreiten 12 MB."));
  const ids = new Set(elements.map((i) => i.id));
  return {
    elements: elements.map((i) => ({
      ...i,
      ...(i.startBinding
        ? { startBinding: ids.has(i.startBinding.id) ? i.startBinding : null }
        : {}),
      ...(i.endBinding
        ? { endBinding: ids.has(i.endBinding.id) ? i.endBinding : null }
        : {}),
    })),
    files: {},
  };
}
export function copyVersionScene(input, assets, makeId) {
  const source = versionScene(input),
    ids = new Map(source.elements.map((i) => [i.id, makeId()])),
    groups = new Map();
  return sceneSchema.parse({
    elements: source.elements.map((i) => {
      if (i.assetId && !assets.has(i.assetId))
        fail(uiText("Eine Datei des gespeicherten Stands fehlt."), 409);
      return {
        ...i,
        id: ids.get(i.id),
        version: 1,
        versionNonce: 1,
        ...(i.assetId ? { assetId: assets.get(i.assetId) } : {}),
        groupPath: (i.groupPath || []).map((g) => {
          if (!groups.has(g)) groups.set(g, makeId());
          return groups.get(g);
        }),
        ...(i.startBinding
          ? {
              startBinding: {
                ...i.startBinding,
                id: ids.get(i.startBinding.id),
              },
            }
          : {}),
        ...(i.endBinding
          ? { endBinding: { ...i.endBinding, id: ids.get(i.endBinding.id) } }
          : {}),
      };
    }),
    files: {},
  });
}
