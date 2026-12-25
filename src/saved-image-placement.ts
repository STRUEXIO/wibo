import { uiText } from "../shared/i18n.mjs";
import type { BoardFile } from "./file-library.ts";
import type { ImageAsset } from "./images.ts";
import { placementAssets } from "./image-placement.ts";
import { requestWithDeadline } from "./save-status.ts";

/** Recheck the whole selection before changing the scene; never upload or retry. */
export async function placeSavedImages(
  ids: string[],
  options: {
    signal: AbortSignal;
    canPlace: () => boolean;
    load: (signal: AbortSignal) => Promise<BoardFile[]>;
    place: (assets: ImageAsset[]) => boolean;
    timeoutMs?: number;
  },
) {
  const selected = [...ids];
  options.signal.throwIfAborted();
  if (
    !selected.length ||
    selected.length > 20 ||
    new Set(selected).size !== selected.length
  )
    throw new Error(uiText("Bitte 1 bis 20 verschiedene Boardbilder auswählen."));
  const checkRights = () => {
    if (!options.canPlace())
      throw new Error(uiText("Du hast derzeit keine Rechte zum Platzieren."));
  };
  checkRights();
  const files = await requestWithDeadline(
    options.load,
    options.signal,
    options.timeoutMs,
  );
  options.signal.throwIfAborted();
  checkRights();
  const assets = placementAssets(selected, files);
  if (!options.place(assets))
    throw new Error(
      uiText("Die Bilder konnten noch nicht platziert werden. Bitte die laufende Bearbeitung abschließen und erneut versuchen."),
    );
}
