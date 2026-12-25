import { uiText } from "../shared/i18n.mjs";
import type { Item } from "./model";
import { renderBox } from "./geometry";
import type { SharedView } from "../shared/workshop.mjs";
import type { Reaction } from "../shared/reactions.mjs";
import type { RaisedHand } from "../shared/hands.mjs";
import {
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { X } from "lucide-react";
import {
  changeParticipantView,
  newParticipantView,
  type ParticipantView,
} from "./participant-view";
import { handQueue } from "../shared/hands.mjs";
import {
  participantList,
  participantPoint,
  participantRoles,
  type ParticipantRole,
  type ParticipantActivity,
} from "./participants";
export type Peer = {
  id: string;
  name: string;
  color: string;
  role: string;
  cursor: { x: number; y: number } | null;
  selection: string[];
  view: SharedView | null;
  invitation: { id: string; expires: number } | null;
  reaction?: Reaction | null;
  hand?: RaisedHand | null;
};
export function Participants({
  peers,
  self,
  onFollow,
  onLocate,
  hideCursors,
  onHideCursors,
  view,
  onView,
}: {
  peers: Peer[];
  self: string;
  onFollow: (id: string) => void;
  onLocate: (id: string) => boolean;
  hideCursors: boolean;
  onHideCursors: (value: boolean) => void;
  view: ParticipantView;
  onView: Dispatch<SetStateAction<ParticipantView>>;
}) {
  const { query, role, activity, limit } = view;
  const [notice, setNotice] = useState("");
  const search = useRef<HTMLInputElement>(null);
  function change(criteria: Partial<Omit<ParticipantView, "limit">>) {
    onView((current) => changeParticipantView(current, criteria));
    setNotice("");
  }
  const results = useMemo(
    () => participantList(peers, self, query, role, activity),
    [peers, self, query, role, activity],
  );
  const queue = handQueue(peers),
    positions = new Map(queue.map((peer, index) => [peer.id, index + 1]));
  return (
    <div
      className="participant-panel"
      onKeyDown={(e) => {
        if (e.key !== "Escape") e.stopPropagation();
      }}
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <p>
        {uiText("Gerade in diesem Board. Jeder geöffnete Tab erscheint als eigene Verbindung.")}
      </p>
      <div className="participant-search">
        <label>
          {uiText("Teilnehmer suchen")}
          <input
            ref={search}
            data-participant-search="true"
            type="search"
            maxLength={200}
            value={query}
            onChange={(e) => change({ query: e.target.value })}
            placeholder={uiText("Name oder Rolle")}
          />
        </label>
        {query && (
          <button
            aria-label={uiText("Teilnehmersuche leeren")}
            title={uiText("Teilnehmersuche leeren")}
            onClick={() => {
              change({ query: "" });
              search.current?.focus();
            }}
          >
            <X size={18} />
          </button>
        )}
      </div>
      <div className="participant-filters">
        <label>
          {uiText("Teilnehmerrolle")}
          <select
            value={role}
            onChange={(e) =>
              change({ role: e.target.value as ParticipantRole })
            }
          >
            <option value="all">{uiText("Alle Rollen")}</option>
            <option value="owner">{uiText("Besitzer")}</option>
            <option value="editor">{uiText("Bearbeiter")}</option>
            <option value="viewer">{uiText("Betrachter")}</option>
            <option value="commenter">{uiText("Kommentierende")}</option>
          </select>
        </label>
        <label>
          {uiText("Aktivität")}
          <select
            value={activity}
            onChange={(e) =>
              change({ activity: e.target.value as ParticipantActivity })
            }
          >
            <option value="all">{uiText("Alle Verbindungen")}</option>
            <option value="hands">{uiText("Mit Wortmeldung (")}{queue.length})</option>
            <option value="sharing">
              {uiText("Teilt Ansicht (")}{peers.filter((peer) => peer.view).length})
            </option>
          </select>
        </label>
      </div>
      <label className="participant-cursor-setting">
        <input
          type="checkbox"
          checked={!hideCursors}
          onChange={(e) => onHideCursors(!e.target.checked)}
        />
        {uiText("Fremde Cursor und Auswahlen anzeigen")}
      </label>
      <small>
        {uiText("Gilt nur für deine Anzeige. Andere sehen deine eigene Präsenz weiterhin.")}
      </small>
      <p role="status">
        {uiText("Angezeigt:")} {Math.min(limit, results.length)} / {results.length} ·{" "}
        {peers.length} {uiText("verbunden")}
      </p>
      {(query || role !== "all" || activity !== "all") && (
        <button
          onClick={() => {
            onView(newParticipantView());
            setNotice("");
            search.current?.focus();
          }}
        >
          {uiText("Teilnehmerfilter zurücksetzen")}
        </button>
      )}
      {notice && <p role="status">{notice}</p>}
      {!peers.length && <p>{uiText("Verbindung wird hergestellt …")}</p>}
      <ul className="participants" aria-label={uiText("Verbundene Teilnehmer")}>
        {results.slice(0, limit).map((p) => (
          <li key={p.id}>
            <span
              className="participant-avatar"
              style={{ background: p.color }}
              aria-hidden="true"
            >
              {p.name.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>
                {p.name}
                {p.id === self ? " (du)" : ""}
              </strong>
              <small>{participantRoles[p.role] || p.role}</small>
              {positions.has(p.id) && (
                <small className="participant-hand">
                  {uiText("Wortmeldung · Position")} {positions.get(p.id)}
                </small>
              )}
              {p.view && (
                <small>
                  {p.view.kind === "frame"
                    ? uiText("Präsentiert einen Rahmen")
                    : uiText("Teilt die Boardansicht")}
                </small>
              )}
            </div>
            {p.id !== self && (
              <div className="participant-actions">
                <button
                  disabled={!participantPoint(p)}
                  aria-label={uiText("Zur Cursorposition von {0}", p.name)}
                  onClick={() => {
                    if (!onLocate(p.id))
                      setNotice(
                        uiText("Die Cursorposition ist nicht mehr verfügbar. Bitte warten, bis sich die Person wieder auf dem Board bewegt."),
                      );
                  }}
                >
                  {uiText("Zum Cursor")}
                </button>
                {p.view && (
                  <button
                    aria-label={uiText("{0} folgen", p.name)}
                    onClick={() => onFollow(p.id)}
                  >
                    {uiText("Folgen")}
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {!!peers.length && !results.length && (
        <p>{uiText("Keine passenden Teilnehmer. Suche oder Filter ändern.")}</p>
      )}
      {results.length > limit && (
        <button
          onClick={() =>
            onView((current) => ({ ...current, limit: current.limit + 20 }))
          }
        >
          {uiText("Weitere Teilnehmer anzeigen")}
        </button>
      )}
      <p className="muted">
        {uiText("„Zum Cursor“ zeigt die zuletzt gemeldete Position einmalig. Ohne aktuelle Cursorposition bleibt die Aktion deaktiviert. „Folgen“ bleibt an der freiwillig geteilten Ansicht. Cursor und Auswahl werden nicht im Board gespeichert und sperren keine Objekte.")}
      </p>
    </div>
  );
}
export function PresenceOverlay({
  peers,
  self,
  items,
  zoom,
}: {
  peers: Peer[];
  self: string;
  items: Item[];
  zoom: number;
}) {
  return (
    <g aria-hidden="true" pointerEvents="none" data-presence-overlay="true">
      {peers
        .filter((p) => p.id !== self)
        .map((p) => (
          <g key={p.id} data-peer={p.id}>
            {items
              .filter((i) => !i.isDeleted && p.selection.includes(i.id))
              .map((i) => {
                const b = renderBox(i, items);
                return (
                  <rect
                    key={i.id}
                    x={b.x - 3 / zoom}
                    y={b.y - 3 / zoom}
                    width={b.width + 6 / zoom}
                    height={b.height + 6 / zoom}
                    fill="none"
                    stroke={p.color}
                    strokeWidth={2 / zoom}
                    strokeDasharray={`${5 / zoom} ${3 / zoom}`}
                  />
                );
              })}
            {p.cursor && (
              <g
                transform={`translate(${p.cursor.x},${p.cursor.y}) scale(${1 / zoom})`}
              >
                <path
                  d="M0 0 L4 21 L9 15 L16 14 Z"
                  fill={p.color}
                  stroke="white"
                  strokeWidth="1.5"
                />
                <rect
                  x="12"
                  y="20"
                  width={Math.min(p.name.length, 22) * 7 + 16}
                  height="24"
                  rx="6"
                  fill={p.color}
                />
                <text
                  x="20"
                  y="36"
                  fill="white"
                  fontSize="12"
                  fontFamily="system-ui"
                >
                  {p.name.length > 22 ? p.name.slice(0, 21) + "…" : p.name}
                </text>
              </g>
            )}
          </g>
        ))}
    </g>
  );
}
