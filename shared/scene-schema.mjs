import { uiText } from "./i18n.mjs";
import { z } from "zod";
import { richTextSchema, plainText, canRichText } from "./rich-text.mjs";
import { canRotate } from "./rotation.mjs";
import { imageCropSchema } from "./image-crop.mjs";
import { validItemLink } from "./item-link.mjs";
import { textFormatSchema, canStyleText } from "./text-style.mjs";
import { canStyleStroke, canFillShape } from "./stroke-style.mjs";
import {
  connectionStyleSchema,
  canStyleConnection,
} from "./connection-style.mjs";
// Tombstones stay in the scene: an old/offline client must not resurrect deletions.
const element = z
  .object({
    ...textFormatSchema.shape,
    richText: richTextSchema.optional(),
    rotation: z.number().min(0).lt(360).optional(),
    ...connectionStyleSchema.shape,
    fillStyle: z.enum(["solid", "none"]).optional(),
    id: z.string().min(1).max(100),
    type: z.enum([
      "rectangle",
      "ellipse",
      "arrow",
      "text",
      "box",
      "diamond",
      "pen",
      "line",
      "frame",
      "image",
      "audio",
      "video",
      "table",
    ]),
    points: z
      .array(
        z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }),
      )
      .min(1)
      .max(2048)
      .optional(),
    startBinding: z
      .object({
        id: z.string().min(1).max(100),
        side: z.enum(["top", "right", "bottom", "left"]),
      })
      .nullable()
      .optional(),
    endBinding: z
      .object({
        id: z.string().min(1).max(100),
        side: z.enum(["top", "right", "bottom", "left"]),
      })
      .nullable()
      .optional(),
    stroke: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    routing: z.enum(["straight", "orthogonal"]).optional(),
    assetId: z.string().uuid().optional(),
    crop: imageCropSchema.optional(),
    playerMode: z.enum(["bar", "window", "modal"]).optional(),
    link: z
      .string()
      .max(2048)
      .refine(validItemLink, { error: () => uiText("Ungültiger Weblink.") })
      .optional(),
    frameOrder: z.number().int().min(0).max(1000000000).optional(),
    frameMinutes: z.number().int().min(1).max(120).optional(),
    tableCells: z
      .array(z.array(z.string().max(1000)).min(1).max(20))
      .min(1)
      .max(50)
      .refine(
        (rows) => rows.every((row) => row.length === rows[0].length),
        { error: () => uiText("Alle Tabellenzeilen brauchen gleich viele Spalten.") },
      )
      .refine(
        (rows) =>
          rows.flat().reduce((sum, cell) => sum + cell.length, 0) <= 20000,
        { error: () => uiText("Eine Tabelle darf höchstens 20.000 Zeichen enthalten.") },
      )
      .optional(),
    tableHeader: z.boolean().optional(),
    tableColumnWidths: z
      .array(z.number().min(0.01).max(100))
      .min(1)
      .max(20)
      .optional(),
    tableCellColors: z
      .array(
        z
          .array(
            z.union([z.literal(""), z.string().regex(/^#[0-9a-fA-F]{6}$/)]),
          )
          .max(20),
      )
      .max(50)
      .optional(),
    mindmapRoot: z.literal(true).optional(),
    mindmapParent: z.string().min(1).max(100).optional(),
    mindmapSide: z.enum(["left", "right"]).optional(),
    mindmapEdge: z.literal(true).optional(),
    mindmapCollapsed: z.literal(true).optional(),
    timeline: z
      .object({
        start: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`))),
        unit: z.enum(["day", "week", "month"]),
        count: z.number().int().min(1).max(40),
      })
      .strict()
      .optional(),
    kanbanColumns: z
      .array(
        z
          .object({
            id: z.string().min(1).max(100),
            title: z.string().max(80),
            limit: z.number().int().min(1).max(999).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(12)
      .refine(
        (columns) => new Set(columns.map((c) => c.id)).size === columns.length,
        { error: () => uiText("Spalten-IDs müssen eindeutig sein.") },
      )
      .optional(),
    frameDescription: z
      .string()
      .min(1)
      .max(2000)
      .refine((value) => !!value.trim(), { error: () => uiText("Leere Anleitung bitte entfernen.") })
      .optional(),
    x: z.number().min(-1000000).max(1000000),
    y: z.number().min(-1000000).max(1000000),
    width: z.number().min(1).max(10000),
    height: z.number().min(1).max(10000),
    text: z.string().max(5000),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    index: z.string().min(1).max(100),
    z: z.number().int().min(-1000000000).max(1000000000).default(0),
    version: z.number().int().min(1).max(2147483647),
    versionNonce: z.number().int(),
    isDeleted: z.boolean(),
    groupPath: z.array(z.string().min(1).max(100)).max(16).default([]),
    lock: z.enum(["none", "all", "position"]).default("none"),
  })
  .superRefine((item, ctx) => {
    if (
      item.richText !== undefined &&
      (!canRichText(item) || plainText(item.richText) !== item.text)
    )
      ctx.addIssue({
        code: "custom",
        message:
          uiText("Text und Teilformatierung müssen übereinstimmen und zu einem Textelement gehören."),
      });
    if (item.rotation !== undefined && !canRotate(item))
      ctx.addIssue({
        code: "custom",
        message: uiText("Dieser Objekttyp unterstützt keine Rotation."),
      });
    if (
      item.playerMode !== undefined &&
      !["audio", "video"].includes(item.type)
    )
      ctx.addIssue({
        code: "custom",
        message: uiText("Nur Medienobjekte haben eine Playerdarstellung."),
      });
    if (item.crop !== undefined && item.type !== "image")
      ctx.addIssue({
        code: "custom",
        message: uiText("Nur Bilder haben einen Bildausschnitt."),
      });
    if (
      !canStyleConnection(item) &&
      ["startMarker", "endMarker"].some((key) => item[key] !== undefined)
    )
      ctx.addIssue({
        code: "custom",
        message: uiText("Liniengestaltung ist nur für Linien und Pfeile verfügbar."),
      });
    if (
      !canStyleStroke(item) &&
      (item.strokeWidth !== undefined || item.strokeStyle !== undefined)
    )
      ctx.addIssue({
        code: "custom",
        message:
          uiText("Konturgestaltung ist nur für Formen, Freihand und Verbindungen verfügbar."),
      });
    if (!canFillShape(item) && item.fillStyle !== undefined)
      ctx.addIssue({
        code: "custom",
        message: uiText("Nur geometrische Formen haben eine optionale Füllung."),
      });
    if (
      !canStyleText(item) &&
      Object.keys(textFormatSchema.shape).some((key) => item[key] !== undefined)
    )
      ctx.addIssue({
        code: "custom",
        message:
          uiText("Textgestaltung ist nur für Notizen, Texte und Formen verfügbar."),
      });
    if ((item.type === "table") !== (item.tableCells !== undefined))
      ctx.addIssue({
        code: "custom",
        message: uiText("Tabellen benötigen Zellen; andere Objekte haben keine."),
      });
    if (
      (item.mindmapRoot ||
        item.mindmapParent ||
        item.mindmapSide ||
        item.mindmapCollapsed) &&
      !["rectangle", "box", "ellipse", "diamond", "text"].includes(item.type)
    )
      ctx.addIssue({
        code: "custom",
        message: uiText("Nur Notizen, Texte und Formen können Mindmap-Themen sein."),
      });
    if (item.mindmapRoot && item.mindmapParent)
      ctx.addIssue({
        code: "custom",
        message: uiText("Ein zentrales Thema hat kein übergeordnetes Thema."),
      });
    if (item.mindmapParent === item.id)
      ctx.addIssue({
        code: "custom",
        message: uiText("Selbstreferenz nicht erlaubt."),
      });
    if (item.mindmapEdge && !["line", "arrow"].includes(item.type))
      ctx.addIssue({
        code: "custom",
        message: uiText("Nur Linien verbinden Mindmap-Themen."),
      });
    if (
      item.tableColumnWidths &&
      item.tableColumnWidths.length !== item.tableCells?.[0]?.length
    )
      ctx.addIssue({
        code: "custom",
        message: uiText("Spaltenbreiten passen nicht zur Tabelle."),
      });
    if (
      item.tableCellColors &&
      (item.tableCellColors.length !== item.tableCells?.length ||
        item.tableCellColors.some(
          (row, r) => row.length !== item.tableCells[r].length,
        ))
    )
      ctx.addIssue({
        code: "custom",
        message: uiText("Zellfarben passen nicht zur Tabelle."),
      });
    if (item.tableHeader !== undefined && item.type !== "table")
      ctx.addIssue({
        code: "custom",
        message: uiText("Nur Tabellen haben eine Kopfzeile."),
      });
    if (item.timeline !== undefined && item.type !== "frame")
      ctx.addIssue({
        code: "custom",
        message: uiText("Nur Rahmen können eine Zeitleiste sein."),
      });
    if (item.timeline !== undefined && item.kanbanColumns !== undefined)
      ctx.addIssue({
        code: "custom",
        message: uiText("Ein Rahmen ist entweder Kanban oder Zeitleiste."),
      });
    if (item.kanbanColumns !== undefined && item.type !== "frame")
      ctx.addIssue({
        code: "custom",
        message: uiText("Nur Rahmen können Kanban-Spalten haben."),
      });
    if (item.frameOrder !== undefined && item.type !== "frame")
      ctx.addIssue({
        code: "custom",
        message: uiText("Nur Rahmen haben eine Präsentationsreihenfolge."),
      });
    if (
      item.type !== "frame" &&
      (item.frameMinutes !== undefined || item.frameDescription !== undefined)
    )
      ctx.addIssue({
        code: "custom",
        message: uiText("Nur Rahmen haben eine Workshopplanung."),
      });
    if (["image", "audio", "video"].includes(item.type) !== !!item.assetId)
      ctx.addIssue({
        code: "custom",
        message:
          uiText("Bild- und Medienobjekte benötigen eine Datei; andere Objekte dürfen keine referenzieren."),
      });
    if (item.routing && !["arrow", "line"].includes(item.type))
      ctx.addIssue({
        code: "custom",
        message: uiText("Nur Verbindungen haben eine Linienführung."),
      });
    if (item.type === "pen" && !item.points)
      ctx.addIssue({ code: "custom", message: uiText("Freihand benötigt Punkte.") });
    if (
      (item.type === "arrow" || item.type === "line") &&
      item.points &&
      item.points.length !== 2
    )
      ctx.addIssue({
        code: "custom",
        message: uiText("Verbindungen benötigen zwei Punkte."),
      });
    if (
      (item.startBinding || item.endBinding) &&
      !["arrow", "line"].includes(item.type)
    )
      ctx.addIssue({
        code: "custom",
        message: uiText("Nur Linien können verbunden werden."),
      });
    if (item.startBinding?.id === item.id || item.endBinding?.id === item.id)
      ctx.addIssue({
        code: "custom",
        message: uiText("Selbstreferenz nicht erlaubt."),
      });
  });
export const sceneSchema = z.object({
  elements: z.array(element).max(10000),
  files: z.object({}).default({}),
});
