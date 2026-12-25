import { uiText, uiLocale } from "../shared/i18n.mjs";
import { type Item, update } from "./model.ts";
import { editable } from "./editor.ts";
import {
  endpoints,
  isConnector,
  labels,
  makeStroke,
  anchor,
  canBind,
  type Point,
} from "./geometry.ts";
import { sceneSchema } from "../shared/scene-schema.mjs";

export type ConnectionDraft = {
  item: Item;
  points: [Point, Point];
  targets: [string, string];
};
export type ConnectionValues = {
  points: [Point, Point];
  detach: [boolean, boolean];
  reverse: boolean;
  routing: "straight" | "orthogonal";
  attach?: [Item["startBinding"], Item["startBinding"]];
};
export type ConnectionAction = "straight" | "orthogonal" | "reverse" | "detach";

/** Prepare the entire selection before committing, preserving unrelated live edits. */
export function connectionSelectionChanges(
  scene: Item[],
  originals: Item[],
  action: ConnectionAction,
): Item[] {
  if (!["straight", "orthogonal", "reverse", "detach"].includes(action))
    throw new Error(uiText("Unbekannte Verbindungsaktion."));
  const unique = new Map(
    originals.filter(isConnector).map((item) => [item.id, item]),
  );
  return [...unique.values()].flatMap((original) => {
    const draft = connectionDraft(scene, original);
    const values = connectionValues(draft);
    if (action === "straight" || action === "orthogonal") {
      const current = scene.find((item) => item.id === original.id);
      if (
        current &&
        (current.routing ?? "straight") !== (original.routing ?? "straight")
      )
        throw new Error(
          uiText("Die Linienführung wurde inzwischen geändert. Bitte die Auswahl erneut prüfen."),
        );
      values.routing = action;
    } else if (action === "reverse") values.reverse = true;
    else values.detach = [true, true];
    return connectionChanges(scene, draft, values);
  });
}
export const bindingSides = {
  get top() { return uiText("Oben"); },
  get right() { return uiText("Rechts"); },
  get bottom() { return uiText("Unten"); },
  get left() { return uiText("Links"); },
};
export function connectionTargets(
  scene: Item[],
  query: string,
  selectedId = "",
) {
  const words = query
    .trim()
    .toLocaleLowerCase(uiLocale())
    .split(/\s+/)
    .filter(Boolean);
  const eligible = scene.filter(canBind);
  const matches = eligible.filter((item) => {
    const text = `${item.text} ${labels[item.type]}`.toLocaleLowerCase(uiLocale());
    return words.every((word) => text.includes(word));
  });
  const options = matches.slice(0, 80);
  const selected = eligible.find((item) => item.id === selectedId);
  const retained =
    !!selected && !options.some((item) => item.id === selected.id);
  if (selected && retained) options.unshift(selected);
  return { options, count: matches.length, selected, retained };
}
export function connectionTargetLabel(item: Item) {
  const name = item.text.trim().slice(0, 70);
  return `${name ? name + " · " : ""}${labels[item.type]} (${Math.round(item.x)}, ${Math.round(item.y)})`;
}
const bindingKeys = ["startBinding", "endBinding"] as const;
const sameBinding = (a: Item["startBinding"], b: Item["startBinding"]) =>
  a?.id === b?.id && a?.side === b?.side;
export function connectionDraft(scene: Item[], item: Item): ConnectionDraft {
  if (item.isDeleted || !isConnector(item))
    throw new Error(uiText("Bitte eine Linie oder einen Pfeil auswählen."));
  return {
    item: structuredClone(item),
    points: endpoints(item, scene),
    targets: bindingKeys.map((key) => {
      const binding = item[key],
        target = scene.find((i) => i.id === binding?.id);
      if (!binding) return uiText("Freier Endpunkt");
      const side = {
        top: "oben",
        right: "rechts",
        bottom: "unten",
        left: "links",
      }[binding.side];
      return `${target ? target.text.trim().slice(0, 70) || labels[target.type] : uiText("Zielobjekt")} · ${side}${target?.isDeleted ? uiText(" (gelöscht, letzter Stand)") : ""}`;
    }) as [string, string],
  };
}
export function connectionValues(draft: ConnectionDraft): ConnectionValues {
  return {
    points: structuredClone(draft.points),
    detach: [false, false],
    reverse: false,
    routing: draft.item.routing ?? "straight",
  };
}
export function connectionMetrics(points: [Point, Point], reverse = false) {
  const [a, b] = reverse ? [points[1], points[0]] : points;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  return {
    distance: Math.hypot(dx, dy),
    angle: dx || dy ? ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360 : 0,
  };
}

/** Only edited coordinate fields conflict. Unedited endpoints follow current targets. */
export function connectionChanges(
  scene: Item[],
  draft: ConnectionDraft,
  values: ConnectionValues,
): Item[] {
  const original = draft.item,
    current = scene.find((i) => i.id === original.id);
  if (
    !current ||
    current.isDeleted ||
    !isConnector(current) ||
    current.type !== original.type
  )
    throw new Error(
      uiText("Die Verbindung ist nicht mehr verfügbar. Bitte die Auswahl erneut öffnen."),
    );
  if (!editable(current))
    throw new Error(
      uiText("Die Verbindung ist gesperrt. Auch „Nur verschieben“ erlaubt keine Änderung ihrer Endpunkte oder Richtung."),
    );
  if (!["straight", "orthogonal"].includes(values.routing))
    throw new Error(uiText("Bitte eine gültige Linienführung wählen."));
  const points = endpoints(current, scene),
    bindings = bindingKeys.map((key) => current[key] ?? null);
  let geometryChanged = values.reverse;
  const conflict = () =>
    new Error(
      uiText("Die bearbeiteten Endpunkte oder Anker wurden inzwischen geändert. Bitte den Dialog mit dem aktuellen Stand erneut öffnen."),
    );
  for (const n of [0, 1] as const) {
    const key = bindingKeys[n],
      detach = values.detach[n] && !!original[key];
    const attachment = values.attach?.[n];
    if (attachment) {
      if (values.detach[n])
        throw new Error(uiText("Bitte entweder ein Ziel wählen oder den Anker lösen."));
      const target = scene.find((item) => item.id === attachment.id);
      if (
        !target ||
        !canBind(target) ||
        !Object.hasOwn(bindingSides, attachment.side)
      )
        throw new Error(
          uiText("Das gewählte Ziel oder seine Seite ist nicht mehr verfügbar. Bitte ein vorhandenes Objekt auswählen."),
        );
      const changedBinding = !sameBinding(attachment, original[key]);
      if (changedBinding || values.reverse) {
        if (
          !sameBinding(original[key], current[key]) ||
          points[n].x !== draft.points[n].x ||
          points[n].y !== draft.points[n].y
        )
          throw conflict();
      }
      if (changedBinding) {
        points[n] = anchor(target, attachment.side);
        bindings[n] = { ...attachment };
        geometryChanged = true;
      }
      continue;
    }
    const changed = (["x", "y"] as const).filter(
      (axis) => values.points[n][axis] !== draft.points[n][axis],
    );
    if (changed.length && original[key] && !detach)
      throw new Error(
        uiText("Bitte zuerst den Anker dieses Endpunkts lösen, um freie Koordinaten einzugeben."),
      );
    if (changed.length || detach || values.reverse) {
      if (!sameBinding(original[key], current[key])) throw conflict();
      const compared =
        detach || values.reverse ? (["x", "y"] as const) : changed;
      if (compared.some((axis) => points[n][axis] !== draft.points[n][axis]))
        throw conflict();
    }
    for (const axis of changed) {
      const value = values.points[n][axis];
      if (!Number.isFinite(value) || Math.abs(value) > 1000000)
        throw new Error(
          uiText("Bitte gültige Endpunktkoordinaten zwischen −1.000.000 und 1.000.000 eingeben."),
        );
      points[n][axis] = value;
    }
    if (detach) bindings[n] = null;
    geometryChanged ||= changed.length > 0 || detach;
  }
  const routeChanged = values.routing !== (original.routing ?? "straight");
  if (
    routeChanged &&
    (current.routing ?? "straight") !== (original.routing ?? "straight")
  )
    throw new Error(
      uiText("Die Linienführung wurde inzwischen geändert. Bitte den Dialog erneut öffnen."),
    );
  if (!geometryChanged && !routeChanged) return [];
  const patch: Partial<Item> = {};
  if (geometryChanged) {
    if (values.reverse) {
      points.reverse();
      bindings.reverse();
    }
    const normalized = makeStroke(current.type as "line" | "arrow", points, []);
    Object.assign(patch, {
      x: normalized.x,
      y: normalized.y,
      width: normalized.width,
      height: normalized.height,
      points: normalized.points,
      startBinding: bindings[0],
      endBinding: bindings[1],
    });
  }
  if (routeChanged) patch.routing = values.routing;
  const result = update(current, patch);
  if (!sceneSchema.safeParse({ elements: [result], files: {} }).success)
    throw new Error(
      uiText("Die Verbindung ist zu groß oder liegt außerhalb des gültigen Bereichs. Ihre Ausdehnung darf je Achse höchstens 10.000 Boardpunkte betragen."),
    );
  return [result];
}
