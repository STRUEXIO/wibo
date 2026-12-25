import { uiText } from "../shared/i18n.mjs";
import {
  Component,
  createContext,
  lazy,
  useContext,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { Dialog } from "./Dialog";
import { FeatureLoadError, retryableFeature } from "./feature-recovery";

export const FeatureRecoveryContext = createContext<{
  reload: (feature: string) => Promise<void>;
  dismiss: (feature: string) => void;
} | null>(null);

class FeatureBoundary extends Component<
  {
    children: ReactNode;
    fallback: (error: unknown) => ReactNode;
  },
  { failed: boolean; error?: unknown }
> {
  state: { failed: boolean; error?: unknown } = { failed: false };
  static getDerivedStateFromError(error: unknown) {
    return { failed: true, error };
  }
  render() {
    return this.state.failed
      ? this.props.fallback(this.state.error)
      : this.props.children;
  }
}

function Failure({
  feature,
  title,
  error,
  onRetry,
  onClose,
  panel,
}: {
  feature: string;
  title: string;
  error: unknown;
  onRetry: () => void;
  onClose: () => void;
  panel: boolean;
}) {
  const recovery = useContext(FeatureRecoveryContext);
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const loading = error instanceof FeatureLoadError;
  const content = (
    <div className="feature-failure">
      <p>
        {uiText("Die Funktion")} <strong>„{title}“</strong>{" "}
        {loading
          ? uiText("konnte nicht geladen werden. Das kann nach einem Update oder bei einer unterbrochenen Verbindung passieren.")
          : uiText("konnte nicht angezeigt werden.")}
      </p>
      <p>
        {uiText("Das Board bleibt geöffnet. Du kannst diese Funktion schließen und weiterarbeiten.")}
      </p>
      {!loading && (
        <p>
          {uiText("Eingaben innerhalb der betroffenen Funktion konnten möglicherweise nicht erhalten werden.")}
        </p>
      )}
      <small>
        {uiText("Falls ein neuer Versuch nicht hilft: Seite neu laden. Zuvor prüfen wir offene Bearbeitungen und die Speicherung deiner Boardänderungen. Es wird nicht automatisch neu geladen.")}
      </small>
      {notice && (
        <p role="alert" className="error">
          {notice}
        </p>
      )}
      <div className="actions">
        <button type="button" disabled={busy} onClick={onClose}>
          {uiText("Zurück zum Board")}
        </button>
        <button type="button" disabled={busy} onClick={onRetry}>
          {uiText("Funktion erneut laden")}
        </button>
        {recovery && (
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setNotice("");
              try {
                await recovery.reload(feature);
              } catch (error) {
                setNotice((error as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? uiText("Speicherstand prüfen …") : uiText("Seite neu laden")}
          </button>
        )}
      </div>
    </div>
  );
  return (
    <div
      onKeyDown={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      {panel ? (
        <section role="region" aria-label={uiText("Funktion nicht verfügbar")}>
          <h3>{uiText("Funktion nicht verfügbar")}</h3>
          {content}
        </section>
      ) : (
        <Dialog title={uiText("Funktion nicht verfügbar")} busy={busy} onClose={onClose}>
          {content}
        </Dialog>
      )}
    </div>
  );
}

export function recoverableLazy<P extends object>(
  loader: () => Promise<{ default: ComponentType<P> }>,
  feature: string,
  title: string | (() => string),
  panel = false,
) {
  const resource = retryableFeature(loader);
  return function RecoverableFeature(props: P) {
    const recovery = useContext(FeatureRecoveryContext);
    const [Loaded, setLoaded] = useState(() => lazy(resource.load)),
      [attempt, setAttempt] = useState(0);
    const close =
      (props as { onClose?: () => void }).onClose ||
      (() => recovery?.dismiss(feature));
    return (
      <FeatureBoundary
        key={attempt}
        fallback={(error) => (
          <Failure
            feature={feature}
            title={typeof title === "function" ? title() : title}
            error={error}
            panel={panel}
            onClose={close}
            onRetry={() => {
              resource.retry();
              setLoaded(() => lazy(resource.load));
              setAttempt((n) => n + 1);
            }}
          />
        )}
      >
        <Loaded {...props} />
      </FeatureBoundary>
    );
  };
}
