import { uiText } from "../shared/i18n.mjs";
import {
  Component,
  lazy,
  Suspense,
  type ComponentType,
  type ReactNode,
} from "react";

/** Loads a named export on first use, so the start page stays small. */
export function lazyNamed<M, K extends keyof M>(
  loader: () => Promise<M>,
  name: K,
) {
  return lazy(async () => ({
    default: (await loader())[name] as ComponentType<any>,
  })) as unknown as M[K];
}

class ChunkBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="admin-settings" role="alert">
        <h2>{uiText("Dieser Bereich konnte nicht geladen werden")}</h2>
        <p>
          {uiText("Vermutlich wurde WiBo gerade aktualisiert oder die Verbindung ist unterbrochen. Bitte die Seite neu laden.")}
        </p>
        <button onClick={() => location.reload()}>{uiText("Seite neu laden")}</button>
      </section>
    );
  }
}

export function PageSuspense({ children }: { children: ReactNode }) {
  return (
    <ChunkBoundary>
      <Suspense
        fallback={
          <p className="page-loading" role="status">
            {uiText("Wird geladen …")}
          </p>
        }
      >
        {children}
      </Suspense>
    </ChunkBoundary>
  );
}
