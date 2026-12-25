import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useId } from "react";
export function Dialog({
  title,
  busy,
  onClose,
  children,
}: {
  title: string;
  busy: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null),
    titleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first =
      root.current?.querySelector<HTMLElement>("input,select,textarea") ||
      root.current?.querySelector<HTMLElement>("button");
    first?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return (
    <div className="overlay">
      <div
        ref={root}
        className="dialog library-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !busy) {
            e.preventDefault();
            onClose();
          }
          if (e.key === "Tab") {
            const fields = Array.from(
              e.currentTarget.querySelectorAll<HTMLElement>(
                "button,input,select,textarea,a[href],summary,[tabindex]",
              ),
            ).filter(
              (el) =>
                !(el as HTMLButtonElement).disabled &&
                el.tabIndex >= 0 &&
                !el.closest("[inert]") &&
                el.getClientRects().length > 0 &&
                getComputedStyle(el).visibility !== "hidden",
            );
            const first = fields[0],
              last = fields.at(-1);
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            } else if (!fields.length) e.preventDefault();
          }
        }}
      >
        <div className="section-heading">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            aria-label={uiText("Dialog schließen")}
            disabled={busy}
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
