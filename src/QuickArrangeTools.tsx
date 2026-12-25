import { uiText } from "../shared/i18n.mjs";
import { useMemo, useState } from "react";
import {
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignHorizontalSpaceAround,
  AlignVerticalSpaceAround,
  ArrowUp,
  ArrowDown,
  ArrowUpToLine,
  ArrowDownToLine,
} from "lucide-react";
import { layoutActions, layoutAvailability, type LayoutAction } from "./layout";
import { stackActions, type StackAction } from "./stack-order";
import type { Item } from "./model";

const alignmentIcons = {
  left: AlignStartVertical,
  center: AlignCenterVertical,
  right: AlignEndVertical,
  top: AlignStartHorizontal,
  middle: AlignCenterHorizontal,
  bottom: AlignEndHorizontal,
  horizontal: AlignHorizontalSpaceAround,
  vertical: AlignVerticalSpaceAround,
};
const orderIcons = {
  forward: ArrowUp,
  backward: ArrowDown,
  front: ArrowUpToLine,
  back: ArrowDownToLine,
};

export function QuickArrangeTools({
  items,
  selected,
  stackDisabled,
  onLayout,
  onStack,
}: {
  items: Item[];
  selected: string[];
  stackDisabled: boolean;
  onLayout: (action: LayoutAction) => void;
  onStack: (action: StackAction) => void;
}) {
  const availability = useMemo(
    () => layoutAvailability(items, selected),
    [items, selected],
  );
  const [error, setError] = useState("");
  function apply(action: () => void) {
    try {
      action();
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function layoutButton(action: LayoutAction) {
    const Icon = alignmentIcons[action],
      label = layoutActions[action];
    const reason =
      action === "horizontal" || action === "vertical"
        ? availability.distributeReason
        : availability.alignReason;
    return (
      <button
        key={action}
        type="button"
        title={reason ? `${label} · ${reason}` : label}
        aria-label={label}
        disabled={!!reason}
        onClick={() => apply(() => onLayout(action))}
      >
        <Icon size={19} />
      </button>
    );
  }
  return (
    <div className="quick-arrange-tools">
      {selected.length > 1 && (
        <>
          <span className="quick-section-label">{uiText("Ausrichten")}</span>
          <div className="arrange-grid" role="group" aria-label={uiText("Ausrichten")}>
            {(
              ["left", "center", "right", "top", "middle", "bottom"] as const
            ).map(layoutButton)}
          </div>
          <span className="quick-section-label">{uiText("Abstände")}</span>
          <div
            className="quick-text-row"
            role="group"
            aria-label={uiText("Abstände verteilen")}
          >
            {layoutButton("horizontal")}
            {layoutButton("vertical")}
          </div>
          {(availability.alignReason || availability.distributeReason) && (
            <small className="arrange-hint">
              {availability.alignReason ||
                uiText("Gleiche Abstände benötigen mindestens drei unabhängige Objekte oder Gruppen.")}
            </small>
          )}
        </>
      )}
      <span className="quick-section-label">{uiText("Ebenen")}</span>
      <div
        className="quick-text-row"
        role="group"
        aria-label={uiText("Ebenenreihenfolge")}
      >
        {(Object.keys(stackActions) as StackAction[]).map((action) => {
          const Icon = orderIcons[action];
          return (
            <button
              key={action}
              type="button"
              title={stackActions[action]}
              aria-label={stackActions[action]}
              disabled={stackDisabled}
              onClick={() => apply(() => onStack(action))}
            >
              <Icon size={19} />
            </button>
          );
        })}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
