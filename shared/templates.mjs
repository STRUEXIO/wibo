import { uiText } from "./i18n.mjs";
import { sceneSchema } from "./scene-schema.mjs";
import { categories } from "./template-kit.mjs";
import { libraryTemplates } from "./template-library.mjs";
const fail = (message, status = 422) => {
  throw Object.assign(new Error(message), { status });
};
export function templateScene(input) {
  const scene = sceneSchema.parse(input);
  const elements = scene.elements.filter((i) => !i.isDeleted);
  if (new Set(elements.map((i) => i.id)).size !== elements.length)
    fail(uiText("Die Vorlage enthält doppelte Objektkennungen."));
  if (!elements.length || elements.length > 1000)
    fail(uiText("Eine Vorlage braucht 1 bis 1.000 sichtbare Objekte."));
  if (
    new Set(elements.filter((i) => i.assetId).map((i) => i.assetId)).size > 20
  )
    fail(uiText("Maximal 20 unterschiedliche Dateien pro Vorlage."));
  if (new TextEncoder().encode(JSON.stringify(elements)).length > 2000000)
    fail(uiText("Die Vorlagenobjekte dürfen insgesamt höchstens 2 MB groß sein."));
  const ids = new Set(elements.map((i) => i.id));
  return {
    elements: elements.map((i) => ({
      ...i,
      ...(i.startBinding
        ? { startBinding: ids.has(i.startBinding.id) ? i.startBinding : null }
        : {}),
      ...(i.endBinding
        ? { endBinding: ids.has(i.endBinding.id) ? i.endBinding : null }
        : {}),
    })),
    files: {},
  };
}
export function cloneTemplate(input, assets, makeId) {
  const source = templateScene(input),
    ids = new Map(source.elements.map((i) => [i.id, makeId()])),
    groups = new Map();
  const result = {
    elements: source.elements.map((i) => {
      if (i.assetId && !assets.has(i.assetId))
        fail(
          uiText("Eine Datei der Vorlage fehlt. Bitte die Vorlage erneut speichern."),
          409,
        );
      return {
        ...i,
        id: ids.get(i.id),
        version: 1,
        versionNonce: 1,
        ...(i.assetId ? { assetId: assets.get(i.assetId) } : {}),
        ...(i.mindmapParent
          ? ids.has(i.mindmapParent)
            ? { mindmapParent: ids.get(i.mindmapParent) }
            : {
                mindmapParent: undefined,
                mindmapSide: undefined,
                mindmapRoot: true,
              }
          : {}),
        groupPath: (i.groupPath || []).map((g) => {
          if (!groups.has(g)) groups.set(g, makeId());
          return groups.get(g);
        }),
        ...(i.startBinding
          ? {
              startBinding: {
                ...i.startBinding,
                id: ids.get(i.startBinding.id),
              },
            }
          : {}),
        ...(i.endBinding
          ? { endBinding: { ...i.endBinding, id: ids.get(i.endBinding.id) } }
          : {}),
      };
    }),
    files: {},
  };
  return sceneSchema.parse(result);
}
function kanbanTemplate() {
  const base = { version: 1, versionNonce: 1, isDeleted: false };
  const titles = [uiText("Ideen"), uiText("Offen"), uiText("In Arbeit"), uiText("Erledigt")];
  // Matches the client layout: 32 title + 40 column header + 12 padding.
  const cards = [
    [uiText("Ideen"), uiText("Was könnten wir noch tun?")],
    [uiText("Offen"), uiText("Aufgabe beschreiben – wer, bis wann?")],
    [uiText("Offen"), uiText("Nächste Aufgabe")],
    [uiText("In Arbeit"), uiText("Was gerade läuft")],
    [uiText("Erledigt"), uiText("Geschafft! Kurz festhalten, was gelernt wurde.")],
  ];
  const colors = {
    [titles[0]]: "#d9ccff",
    [titles[1]]: "#fff0ab",
    [titles[2]]: "#c8eadb",
    [titles[3]]: "#e3e9e5",
  };
  const rows = {};
  const elements = [
    {
      ...base,
      id: "kanban-1",
      type: "frame",
      x: 40,
      y: 40,
      width: 280 * titles.length,
      height: 560,
      text: uiText("Aufgabenboard"),
      color: "#ffffff",
      index: "0001",
      z: 0,
      frameOrder: 0,
      kanbanColumns: titles.map((title, i) => ({ id: `col-${i + 1}`, title })),
    },
    ...cards.map(([column, text], n) => {
      const col = titles.indexOf(column);
      const row = (rows[column] = (rows[column] ?? -1) + 1);
      return {
        ...base,
        id: `kanban-${n + 2}`,
        type: "rectangle",
        x: 40 + col * 280 + 12,
        y: 40 + 84 + row * 172,
        width: 256,
        height: 160,
        text,
        color: colors[column],
        index: String(n + 2).padStart(4, "0"),
        z: n + 1,
      };
    }),
  ];
  return {
    id: "builtin:kanban",
    title: uiText("Aufgabenboard (Kanban)"),
    description:
      uiText("Aufgaben als Notizen in Spalten ziehen – sie ordnen sich automatisch ein. Spalten lassen sich im Rahmenmenü anpassen."),
    builtin: true,
    archived: false,
    scene: sceneSchema.parse({ elements, files: {} }),
  };
}
function mindmapTemplate() {
  const base = { version: 1, versionNonce: 1, isDeleted: false };
  let n = 0;
  const node = (id, type, x, y, width, height, text, color, extra = {}) => ({
    ...base,
    id,
    type,
    x,
    y,
    width,
    height,
    text,
    color,
    textAlign: "center",
    verticalAlign: "middle",
    index: String(++n).padStart(4, "0"),
    z: 10 + n,
    ...extra,
  });
  const nodes = [
    node("mm-root", "ellipse", -110, -50, 220, 100, uiText("Unser Thema"), "#2f7a64", {
      mindmapRoot: true,
      textColor: "#ffffff",
      fontWeight: 700,
    }),
    node("mm-goals", "box", 182, -73, 180, 64, uiText("Ziele"), "#c8eadb", {
      mindmapParent: "mm-root",
      mindmapSide: "right",
    }),
    node("mm-ideas", "box", 182, 42, 180, 64, uiText("Ideen"), "#fff0ab", {
      mindmapParent: "mm-root",
      mindmapSide: "right",
    }),
    node("mm-people", "box", -362, -73, 180, 64, uiText("Beteiligte"), "#d9ccff", {
      mindmapParent: "mm-root",
      mindmapSide: "left",
    }),
    node("mm-steps", "box", -362, 9, 180, 64, uiText("Nächste Schritte"), "#ffd6c2", {
      mindmapParent: "mm-root",
      mindmapSide: "left",
    }),
    node(
      "mm-goal-1",
      "box",
      434,
      -106,
      160,
      56,
      uiText("Was soll gelingen?"),
      "#c8eadb",
      {
        mindmapParent: "mm-goals",
        mindmapSide: "right",
      },
    ),
    node(
      "mm-goal-2",
      "box",
      434,
      -32,
      160,
      56,
      uiText("Woran erkennen wir es?"),
      "#c8eadb",
      {
        mindmapParent: "mm-goals",
        mindmapSide: "right",
      },
    ),
  ];
  const byId = new Map(nodes.map((i) => [i.id, i]));
  const edges = nodes
    .filter((i) => i.mindmapParent)
    .map((child) => {
      const parent = byId.get(child.mindmapParent);
      const right = child.mindmapSide === "right";
      const a = {
          x: right ? parent.x + parent.width : parent.x,
          y: parent.y + parent.height / 2,
        },
        b = {
          x: right ? child.x : child.x + child.width,
          y: child.y + child.height / 2,
        };
      const x = Math.min(a.x, b.x),
        y = Math.min(a.y, b.y),
        width = Math.max(1, Math.abs(a.x - b.x)),
        height = Math.max(1, Math.abs(a.y - b.y));
      return {
        ...base,
        id: `edge-${child.id}`,
        type: "line",
        x,
        y,
        width,
        height,
        text: "",
        color: "#fff0ab",
        stroke: "#7a9a8d",
        routing: "orthogonal",
        mindmapEdge: true,
        points: [
          { x: (a.x - x) / width, y: (a.y - y) / height },
          { x: (b.x - x) / width, y: (b.y - y) / height },
        ],
        startBinding: { id: parent.id, side: right ? "right" : "left" },
        endBinding: { id: child.id, side: right ? "left" : "right" },
        index: String(++n).padStart(4, "0"),
        z: 0,
      };
    });
  return {
    id: "builtin:mindmap",
    title: "Mindmap",
    description:
      uiText("Ein Thema gemeinsam auffächern. Thema auswählen, mit Tab Unterthemen und mit Umschalt+Enter Nachbarthemen ergänzen."),
    builtin: true,
    archived: false,
    scene: sceneSchema.parse({ elements: [...edges, ...nodes], files: {} }),
  };
}
const order = Object.keys(categories);
/** Built-in templates, sorted by category. */
export const createBuiltinTemplates = () => [
  ...libraryTemplates().map(({ elements, ...t }) => ({
    ...t,
    builtin: true,
    archived: false,
    scene: sceneSchema.parse({ elements, files: {} }),
  })),
  { ...kanbanTemplate(), category: "projects" },
  { ...mindmapTemplate(), category: "ideas" },
]
  .map((t, i) => ({ t, i }))
  .sort(
    (a, b) =>
      order.indexOf(a.t.category) - order.indexOf(b.t.category) || a.i - b.i,
  )
  .map(({ t }) => t);
export const builtinTemplates = createBuiltinTemplates();
export { categories as templateCategories };
