// Restore the current entry before asking, so cancelling Back/Forward keeps both
// the URL and the rendered workspace. Only explicit acceptance traverses again.
export function workspaceHistory(
  history: Pick<History, "state" | "pushState" | "replaceState" | "go">,
  currentUrl: () => string,
  blocked: () => boolean,
  ask: (proceed: () => void) => void,
  apply: () => void,
) {
  const indexOf = (state: any): number | undefined =>
    Number.isSafeInteger(state?.wiboIndex) ? state.wiboIndex : undefined;
  let current = indexOf(history.state) ?? 0;
  history.replaceState(
    { ...history.state, wiboIndex: current },
    "",
    currentUrl(),
  );
  let restoring: number | undefined;
  let accepted: number | undefined;
  let generation = 0;
  return {
    push(url: string) {
      generation++;
      restoring = accepted = undefined;
      history.pushState({ wiboIndex: ++current }, "", url);
    },
    pop() {
      const target = indexOf(history.state);
      // Unindexed same-document entries (for example a manually edited hash)
      // do not represent a board route; retain the mounted workspace while dirty.
      if (target === undefined) {
        if (blocked()) return;
        history.replaceState(
          { ...history.state, wiboIndex: current },
          "",
          currentUrl(),
        );
        apply();
        return;
      }
      if (restoring !== undefined) {
        if (target !== current) {
          history.go(current - target);
          return;
        }
        const destination = restoring,
          ticket = ++generation;
        restoring = undefined;
        ask(() => {
          if (ticket !== generation) return;
          accepted = destination;
          history.go(destination - current);
        });
        return;
      }
      if (target !== current && target !== accepted && blocked()) {
        restoring = target;
        history.go(current - target);
        return;
      }
      accepted = undefined;
      current = target;
      generation++;
      apply();
    },
  };
}
