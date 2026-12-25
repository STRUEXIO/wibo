import { uiText } from "../shared/i18n.mjs";
import { useMemo, useState } from "react";
import {
  Crosshair,
  Link2,
  ListChecks,
  LockKeyhole,
  Move,
  MoreHorizontal,
  X,
} from "lucide-react";
import { ActionMenu } from "./ActionMenu";
import { LockOptions } from "./LockOptions";
import { labels } from "./geometry";
import {
  emptyLayerFilter,
  filterLayers,
  layerIndex,
  layerTitle,
  lockLabels,
  type LayerFilter,
} from "./layer-list";
import type { Item } from "./model";
import { StackOrder } from "./StackOrder";
import type { StackAction } from "./stack-order";
import { editable } from "./editor";

export function Layers({
  items,
  selected,
  multiple,
  onMultipleChange,
  onSelect,
  onFocus,
  onLink,
  onLock,
  onClose,
  writable,
  orderingDisabled,
  onArrange,
}: {
  items: Item[];
  selected: string[];
  multiple: boolean;
  onMultipleChange: (value: boolean) => void;
  onSelect: (ids: string[], additive: boolean) => void;
  onFocus: (item: Item) => void;
  onLink: (item: Item) => void;
  onLock: (item: Item, lock: Item["lock"]) => void;
  onClose: () => void;
  writable: boolean;
  orderingDisabled: boolean;
  onArrange: (action: StackAction) => void;
}) {
  const [filter, setFilter] = useState<LayerFilter>({ ...emptyLayerFilter });
  const [limit, setLimit] = useState(100);
  const index = useMemo(() => layerIndex(items), [items]);
  const matches = useMemo(
    () => filterLayers(index, filter, selected),
    [index, filter, selected],
  );
  const selectedIds = new Set(selected);
  const visibleSelected = matches.filter((item) =>
    selectedIds.has(item.id),
  ).length;
  const totalSelected = index.ordered.filter((item) =>
    selectedIds.has(item.id),
  ).length;
  const group = index.groups.get(filter.group);
  const activeFilter = Object.keys(emptyLayerFilter).some(
    (key) =>
      filter[key as keyof LayerFilter] !==
      emptyLayerFilter[key as keyof LayerFilter],
  );
  function change(patch: Partial<LayerFilter>) {
    setFilter((current) => ({ ...current, ...patch }));
    setLimit(100);
  }
  return (
    <div
      className="layers-panel"
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <label className="layer-search">
        {uiText("Objekte suchen")}
        <input
          type="search"
          value={filter.query}
          placeholder={uiText("Text, Typ oder Gruppe …")}
          onChange={(e) => change({ query: e.target.value })}
        />
      </label>
      <details className="layer-filter-section">
        <summary>Filter{activeFilter ? uiText(" · aktiv") : ""}</summary>
        <div className="layer-filters">
          <div className="layer-filter-pair">
            <label>
              {uiText("Objekttyp")}
              <select
                value={filter.type}
                onChange={(e) =>
                  change({ type: e.target.value as LayerFilter["type"] })
                }
              >
                <option value="">{uiText("Alle Typen")}</option>
                {Object.entries(labels).map(([type, label]) => (
                  <option key={type} value={type}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {uiText("Sperrstatus")}
              <select
                value={filter.lock}
                onChange={(e) =>
                  change({ lock: e.target.value as LayerFilter["lock"] })
                }
              >
                <option value="">{uiText("Alle Sperrmodi")}</option>
                <option value="locked">{uiText("Beide Sperrmodi")}</option>
                {Object.entries(lockLabels).map(([lock, label]) => (
                  <option key={lock} value={lock}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            {uiText("Gruppe")}
            <select
              value={filter.group}
              onChange={(e) => change({ group: e.target.value })}
            >
              <option value="">{uiText("Alle Gruppen und Einzelelemente")}</option>
              {filter.group && !group && (
                <option value={filter.group}>
                  {uiText("Gruppe nicht mehr vorhanden")}
                </option>
              )}
              {[...index.groups].map(([id, value]) => (
                <option key={id} value={id}>
                  {value.path} · {value.items.length}
                </option>
              ))}
            </select>
          </label>
          <label className="layer-selected-filter">
            <input
              type="checkbox"
              checked={filter.selectedOnly}
              onChange={(e) => change({ selectedOnly: e.target.checked })}
            />
            {uiText("Nur ausgewählte Objekte")}
          </label>
          {activeFilter && (
            <button onClick={() => change(emptyLayerFilter)}>
              {uiText("Filter zurücksetzen")}
            </button>
          )}
        </div>
      </details>
      <p className="layer-result-count" role="status">
        {matches.length} {uiText("von")} {index.ordered.length} {uiText("Objekten ·")} {totalSelected}{" "}
        {uiText("ausgewählt")}
        {totalSelected > visibleSelected
          ? uiText(" ({0} außerhalb des Filters)", totalSelected - visibleSelected)
          : ""}
      </p>
      <div className="layer-selection-tools">
        <button
          aria-pressed={multiple}
          title={uiText("Mehrere Objekte ohne Umschalttaste auswählen")}
          onClick={() => onMultipleChange(!multiple)}
        >
          <ListChecks size={18} /> {uiText("Mehrfachauswahl")}
        </button>
        <button
          aria-label={uiText("Auswahl aufheben")}
          title={uiText("Auswahl aufheben")}
          disabled={!totalSelected}
          onClick={() => onSelect([], false)}
        >
          <X size={18} />
        </button>
      </div>
      {writable && totalSelected > 0 && (
        <div className="layer-order">
          <span>
            {totalSelected === 1
              ? uiText("Ausgewähltes Objekt anordnen")
              : uiText("Alle {0} ausgewählten Objekte anordnen", totalSelected)}
          </span>
          <StackOrder
            disabled={
              orderingDisabled ||
              index.ordered.some(
                (item) => selectedIds.has(item.id) && !editable(item),
              )
            }
            onArrange={onArrange}
          />
        </div>
      )}
      {group && (
        <button
          className="layer-group-select"
          onClick={(e) =>
            onSelect(
              group.items.map((item) => item.id),
              multiple || e.shiftKey || e.ctrlKey || e.metaKey,
            )
          }
        >
          {uiText("Gesamte")} {group.name} {uiText("auswählen (")}{group.items.length})
        </button>
      )}
      <small>
        {uiText("Oben liegt vorne. Gruppenbestandteile einzeln auswählen; Umschalt oder Strg/⌘ ergänzt die Auswahl.")}
      </small>
      {!matches.length && (
        <p>
          {index.ordered.length
            ? uiText("Keine passenden Objekte. Passe die Filter an.")
            : uiText("Noch keine Objekte auf diesem Board.")}
        </p>
      )}
      <ul className="layer-list" aria-label={uiText("Objekte von vorne nach hinten")}>
        {matches.slice(0, limit).map((item) => {
          const title = layerTitle(item);
          return (
            <li className="layer-row" key={item.id}>
              <div className="layer-row-heading">
                <button
                  className="object-row"
                  aria-pressed={selectedIds.has(item.id)}
                  onKeyDown={(e) => {
                    if (
                      !["ArrowUp", "ArrowDown", "Home", "End"].includes(
                        e.key,
                      ) ||
                      e.altKey ||
                      e.ctrlKey ||
                      e.metaKey
                    )
                      return;
                    e.preventDefault();
                    const rows = Array.from(
                      e.currentTarget
                        .closest("ul")!
                        .querySelectorAll<HTMLButtonElement>(".object-row"),
                    );
                    const current = rows.indexOf(e.currentTarget);
                    const next =
                      e.key === "Home"
                        ? 0
                        : e.key === "End"
                          ? rows.length - 1
                          : Math.max(
                              0,
                              Math.min(
                                rows.length - 1,
                                current + (e.key === "ArrowDown" ? 1 : -1),
                              ),
                            );
                    rows[next]?.focus();
                  }}
                  onClick={(e) =>
                    onSelect(
                      [item.id],
                      multiple || e.shiftKey || e.ctrlKey || e.metaKey,
                    )
                  }
                >
                  <span aria-hidden="true" style={{ background: item.color }} />
                  <div>
                    <span className="layer-title">{title}</span>
                    <small>
                      {labels[item.type]}
                      {item.lock && item.lock !== "none"
                        ? ` · ${lockLabels[item.lock]}`
                        : ""}
                    </small>
                  </div>
                </button>
                <button
                  className="layer-focus"
                  aria-label={uiText("Auf Board zeigen: ") + title}
                  title={uiText("Auf Board zeigen")}
                  onClick={() => onFocus(item)}
                >
                  <Crosshair size={18} />
                </button>
                <ActionMenu
                  label={uiText("Objektaktionen: ") + title}
                  icon={
                    item.lock === "all" ? (
                      <LockKeyhole size={18} />
                    ) : item.lock === "position" ? (
                      <Move size={18} />
                    ) : (
                      <MoreHorizontal size={18} />
                    )
                  }
                  iconOnly
                  className="layer-focus"
                  panelClassName="layer-object-menu"
                >
                  {writable && (
                    <LockOptions
                      items={[item]}
                      busy={orderingDisabled}
                      onChange={(lock) => onLock(item, lock)}
                    />
                  )}
                  <button onClick={() => onLink(item)}>
                    <Link2 size={18} /> {uiText("Link zu diesem Element")}
                  </button>
                </ActionMenu>
              </div>
              {!!item.groupPath?.length && (
                <div className="layer-group-path" aria-label={uiText("Gruppenpfad")}>
                  {item.groupPath.map((id) => (
                    <button
                      key={id}
                      aria-pressed={filter.group === id}
                      onClick={() => change({ group: id })}
                    >
                      {index.groups.get(id)?.name}
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {matches.length > limit && (
        <button
          className="layer-load-more"
          onClick={() => setLimit((current) => current + 100)}
        >
          {uiText("Weitere")} {Math.min(100, matches.length - limit)} {uiText("anzeigen (")}
          {Math.min(limit, matches.length)} {uiText("von")} {matches.length})
        </button>
      )}
    </div>
  );
}
