import { uiText } from "../shared/i18n.mjs";
import { stackActions, type StackAction } from "./stack-order";

export function StackOrder({
  disabled,
  onArrange,
}: {
  disabled: boolean;
  onArrange: (action: StackAction) => void;
}) {
  return (
    <select
      aria-label={uiText("Ebenenreihenfolge")}
      title={uiText("Ausgewählte Objekte anordnen")}
      value=""
      disabled={disabled}
      onChange={(event) => {
        if (event.target.value) onArrange(event.target.value as StackAction);
      }}
    >
      <option value="" disabled>
        {uiText("Anordnen …")}
      </option>
      {Object.entries(stackActions).map(([action, label]) => (
        <option key={action} value={action}>
          {label}
        </option>
      ))}
    </select>
  );
}
