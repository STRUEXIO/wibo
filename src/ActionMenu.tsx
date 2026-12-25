import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";

export function ActionMenu({
  label,
  icon,
  children,
  className = "",
  iconOnly = false,
  keepOpen = false,
  panelClassName = "",
}: {
  label: string;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  iconOnly?: boolean;
  keepOpen?: boolean;
  panelClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  function close(focus = false) {
    setOpen(false);
    if (focus) trigger.current?.focus();
  }
  useLayoutEffect(() => {
    if (!open || !panel.current || !trigger.current) return;
    const box = panel.current;
    const position = () => {
      if (!trigger.current) return;
      const anchor = trigger.current.getBoundingClientRect();
      box.style.left = `${Math.max(8, Math.min(anchor.left, document.documentElement.clientWidth - box.offsetWidth - 8))}px`;
      box.style.top = `${Math.max(8, Math.min(anchor.bottom + 8, innerHeight - box.offsetHeight - 8))}px`;
    };
    position();
    box
      .querySelector<HTMLElement>("button:not(:disabled),input,select")
      ?.focus();
    const observer = new ResizeObserver(position);
    observer.observe(box);
    return () => observer.disconnect();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (
        !panel.current?.contains(e.target as Node) &&
        !trigger.current?.contains(e.target as Node)
      )
        close();
    };
    const resize = () => close();
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", resize);
    };
  }, [open]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`action-menu-trigger ${className}`}
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {icon}
        {!iconOnly && (
          <>
            <span>{label}</span>
            <ChevronDown size={14} />
          </>
        )}
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            className={`action-popover ${panelClassName}`}
            role="dialog"
            aria-label={label}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") {
                e.preventDefault();
                close(true);
              }
            }}
            onBlur={(e) => {
              if (
                e.relatedTarget &&
                !e.currentTarget.contains(e.relatedTarget as Node)
              )
                close();
            }}
            onCopy={(e) => e.stopPropagation()}
            onCut={(e) => e.stopPropagation()}
            onPaste={(e) => e.stopPropagation()}
            onClick={(e) => {
              const button = (e.target as HTMLElement).closest(
                "button:not(:disabled)",
              );
              if (
                button &&
                (!keepOpen || button.hasAttribute("data-menu-close"))
              )
                close(true);
            }}
          >
            <strong className="popover-title">{label}</strong>
            {Children.map(children, (child) => {
              if (
                !isValidElement<{
                  children?: ReactNode;
                  "aria-label"?: string;
                }>(child) ||
                child.type !== "button"
              )
                return child;
              const name = child.props["aria-label"];
              const hasText = Children.toArray(child.props.children).some(
                (value) => typeof value === "string" && value.trim(),
              );
              return name && !hasText
                ? cloneElement(
                    child,
                    {},
                    child.props.children,
                    <span>{name}</span>,
                  )
                : child;
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
