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
      aria-label="Ebenenreihenfolge"
      title="Ausgewählte Objekte anordnen"
      value=""
      disabled={disabled}
      onChange={(event) => {
        if (event.target.value) onArrange(event.target.value as StackAction);
      }}
    >
      <option value="" disabled>
        Anordnen …
      </option>
      {Object.entries(stackActions).map(([action, label]) => (
        <option key={action} value={action}>
          {label}
        </option>
      ))}
    </select>
  );
}
