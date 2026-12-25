import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Search,
  X,
  LockKeyhole,
  Move,
} from "lucide-react";
import type { Item } from "./model";
import { labels } from "./geometry";
import {
  sceneMap,
  visibleWorld,
  mapPoint,
  type Camera,
  type SearchKind,
} from "./navigation";

export function ResultControls({
  index,
  total,
  onStep,
  onOpen,
  onClose,
}: {
  index: number;
  total: number;
  onStep: (step: -1 | 1) => void;
  onOpen: () => void;
  onClose: () => void;
}) {
  return (
    <div
      className="search-navigation"
      role="toolbar"
      aria-label="Suchtreffer durchgehen"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
    >
      <button aria-label="Suche öffnen" title="Suche öffnen" onClick={onOpen}>
        <Search size={17} />
      </button>
      <span role="status">
        {index + 1} / {total}
      </span>
      <button aria-label="Vorheriger Treffer" onClick={() => onStep(-1)}>
        <ArrowLeft size={17} />
      </button>
      <button aria-label="Nächster Treffer" onClick={() => onStep(1)}>
        <ArrowRight size={17} />
      </button>
      <button aria-label="Treffernavigation schließen" onClick={onClose}>
        <X size={17} />
      </button>
    </div>
  );
}

export function BoardNavigator({
  items,
  results,
  query,
  kind,
  activeId,
  view,
  size,
  onQuery,
  onKind,
  onLocate,
  onStep,
  onCenter,
  onFit,
  onClose,
}: {
  items: Item[];
  results: Item[];
  query: string;
  kind: SearchKind;
  activeId?: string;
  view: Camera;
  size: { width: number; height: number };
  onQuery: (q: string) => void;
  onKind: (kind: SearchKind) => void;
  onLocate: (item: Item) => void;
  onStep: (step: -1 | 1) => void;
  onCenter: (point: { x: number; y: number }) => void;
  onFit: () => void;
  onClose: () => void;
}) {
  const map = useMemo(() => sceneMap(items), [items]);
  const visible = visibleWorld(view, size);
  const [limit, setLimit] = useState(80);
  const rows = results.slice(0, limit);
  const activeIndex = results.findIndex((r) => r.id === activeId);
  return (
    <div
      className="board-navigator"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
          e.preventDefault();
          e.currentTarget.querySelector<HTMLInputElement>("input")?.focus();
        }
      }}
    >
      <label>
        Im Board suchen
        <input
          autoFocus
          type="search"
          value={query}
          maxLength={200}
          placeholder="Text, Bildbeschreibung oder Objekttyp …"
          onChange={(e) => {
            setLimit(80);
            onQuery(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onStep(e.shiftKey ? -1 : 1);
            }
          }}
        />
      </label>
      <label>
        Objekttyp
        <select
          value={kind}
          onChange={(e) => {
            setLimit(80);
            onKind(e.target.value as SearchKind);
          }}
        >
          <option value="all">Alle Objekte</option>
          {Object.entries(labels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="navigator-summary">
        <span role="status">
          {results.length} Treffer
          {activeIndex >= 0 ? ` · ${activeIndex + 1} angezeigt` : ""}
        </span>
        {(query || kind !== "all") && (
          <button
            onClick={() => {
              onQuery("");
              onKind("all");
              setLimit(80);
            }}
          >
            Zurücksetzen
          </button>
        )}
      </div>
      <p className="navigator-help">
        Enter: nächster Treffer · Umschalt+Enter: zurück. Texte und
        Bildbeschreibungen dieses Boards; auch gesperrte Objekte.
      </p>
      <details className="navigator-map" open={!query && kind === "all"}>
        <summary>Übersichtskarte</summary>
        <svg
          viewBox={`${map.area.x} ${map.area.y} ${map.area.width} ${map.area.height}`}
          role="img"
          tabIndex={0}
          aria-label="Übersichtskarte. Klicken zum Zentrieren, Pfeiltasten zum Verschieben, Pos1 für das gesamte Board."
          onPointerUp={(e) => {
            if (e.button !== 0 || !map.boxes.length) return;
            const r = e.currentTarget.getBoundingClientRect();
            onCenter(
              mapPoint(
                map.area,
                (e.clientX - r.left) / r.width,
                (e.clientY - r.top) / r.height,
              ),
            );
            onClose();
          }}
          onKeyDown={(e) => {
            if (e.key === "Home") {
              e.preventDefault();
              onFit();
            }
            if (
              ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
                e.key,
              )
            ) {
              e.preventDefault();
              const step = (e.shiftKey ? 300 : 100) / view.z;
              onCenter({
                x:
                  visible.x +
                  visible.width / 2 +
                  (e.key === "ArrowLeft"
                    ? -step
                    : e.key === "ArrowRight"
                      ? step
                      : 0),
                y:
                  visible.y +
                  visible.height / 2 +
                  (e.key === "ArrowUp"
                    ? -step
                    : e.key === "ArrowDown"
                      ? step
                      : 0),
              });
            }
          }}
        >
          {map.boxes.map((box) => (
            <rect
              key={box.id}
              x={box.x}
              y={box.y}
              width={Math.max(1, box.width)}
              height={Math.max(1, box.height)}
              fill={box.type === "frame" ? "none" : box.color}
              stroke={box.id === activeId ? "#734ba1" : "#8c9d91"}
              vectorEffect="non-scaling-stroke"
              strokeWidth={box.id === activeId ? 2 : 0.6}
            />
          ))}
          <rect
            {...visible}
            fill="#367b6320"
            stroke="#245a48"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        </svg>
        <small>
          Flächenübersicht ohne Texte oder Bilddetails. Grün markiert deinen
          Ausschnitt.
        </small>
        <button onClick={onFit} disabled={!map.boxes.length}>
          Gesamtes Board anzeigen
        </button>
      </details>
      <div className="navigator-results" aria-label="Suchergebnisse">
        {rows.map((item) => (
          <button
            key={item.id}
            className="navigator-result"
            aria-current={item.id === activeId ? "true" : undefined}
            onClick={() => onLocate(item)}
          >
            <span className="navigator-result-type">
              {labels[item.type]}
              {item.lock === "all" ? (
                <LockKeyhole size={14} aria-label="Gesperrt" />
              ) : item.lock === "position" ? (
                <Move size={14} aria-label="Nur verschieben" />
              ) : null}
            </span>
            <strong>
              {item.text.trim() || `${labels[item.type]} ohne Beschriftung`}
            </strong>
            <small>Auf dem Board anzeigen</small>
          </button>
        ))}
      </div>
      {!results.length && (
        <p>
          {items.some((i) => !i.isDeleted)
            ? "Keine passenden Objekte. Suchtext oder Objekttyp ändern."
            : "Dieses Board ist noch leer."}
        </p>
      )}
      {results.length > rows.length && (
        <button
          className="navigator-more"
          onClick={() => setLimit((n) => n + 80)}
        >
          Weitere Treffer anzeigen ({results.length - rows.length})
        </button>
      )}
    </div>
  );
}
