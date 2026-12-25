import { uiText } from "../shared/i18n.mjs";
export class FeatureLoadError extends Error {
  constructor(cause: unknown) {
    super(uiText("Die Funktion konnte nicht geladen werden."), { cause });
    this.name = "FeatureLoadError";
  }
}

/** Share successful loads and failures; only an explicit retry resets the cache. */
export function retryableFeature<T>(loader: () => Promise<T>) {
  let pending: Promise<T> | undefined;
  return {
    load: () =>
      (pending ??= Promise.resolve()
        .then(loader)
        .catch((error) => {
          throw new FeatureLoadError(error);
        })),
    retry: () => {
      pending = undefined;
    },
  };
}

export type RecoveryState = {
  dirty: boolean;
  saving: boolean;
  busy: boolean;
  commentDrafts: boolean;
  drafts: string[];
};
export function reloadBlocker(state: RecoveryState, failedFeature: string) {
  if (state.busy || state.saving)
    return uiText("Eine Bearbeitung, Übertragung oder Speicherung läuft noch. Bitte zuerst abschließen und danach erneut wählen.");
  if (state.commentDrafts)
    return uiText("Es gibt ungesendete Kommentarentwürfe. Bitte zum Board zurückkehren und diese zuerst senden oder leeren.");
  if (state.drafts.some((id) => id !== failedFeature))
    return uiText("Eine andere Bearbeitung ist noch offen. Bitte zuerst zum Board zurückkehren und sie abschließen.");
  return undefined;
}

/** No navigation here: the caller may reload only after this resolves successfully. */
export async function prepareFeatureReload(
  read: () => RecoveryState,
  flush: () => Promise<unknown>,
  failedFeature: string,
) {
  const first = read(),
    blocker = reloadBlocker(first, failedFeature);
  if (blocker) throw new Error(blocker);
  if (first.dirty) {
    const saved = await flush();
    if (saved !== true)
      throw new Error(
        uiText("Die Boardänderungen konnten noch nicht bestätigt werden. Das Board bleibt geöffnet; bitte Verbindung prüfen und später erneut versuchen."),
      );
  }
  const latest = read(),
    lateBlocker = reloadBlocker(latest, failedFeature);
  if (lateBlocker) throw new Error(lateBlocker);
  if (latest.dirty)
    throw new Error(
      uiText("Es gibt noch ungespeicherte Boardänderungen. Bitte kurz warten und erneut versuchen."),
    );
}
