import { uiText } from "../shared/i18n.mjs";
import { BoardMedia } from "./BoardMedia";
import type { Item } from "./model";
import { useId } from "react";
import { BoardImage } from "./BoardImage";
import { isConnector, connectorPath } from "./geometry";
import { connectionPaint, markerShapes } from "../shared/connection-style.mjs";
import { strokePaint } from "../shared/stroke-style.mjs";
import { textBox, textCss } from "./text-format";
import { connectionLabel, labelFont, labelSize } from "./connection-label";
import { KANBAN_HEADER, KANBAN_TITLE, columnsOf } from "./kanban";
import { datePosition, today } from "./timeline";
import { columnFractions } from "./table";
import { localRotation } from "../shared/rotation.mjs";
import { textRuns } from "../shared/rich-text.mjs";
import { runCss } from "./rich-text";

/** Red line at today's date inside a timeline frame. */
function TodayMarker({ frame }: { frame: Item }) {
  const timeline = frame.timeline!;
  const at = datePosition(timeline, today());
  if (at < 0 || at > timeline.count) return null;
  const x = (at / timeline.count) * frame.width;
  return (
    <g pointerEvents="none" aria-hidden="true">
      <line
        x1={x}
        x2={x}
        y1={KANBAN_TITLE + KANBAN_HEADER}
        y2={frame.height}
        stroke="#c2410c"
        strokeWidth="2"
        strokeDasharray="6 4"
      />
      <rect
        x={x - 22}
        y={KANBAN_TITLE + KANBAN_HEADER - 2}
        width="44"
        height="16"
        rx="8"
        fill="#c2410c"
      />
      <text
        x={x}
        y={KANBAN_TITLE + KANBAN_HEADER + 10}
        textAnchor="middle"
        fontSize="10"
        fontWeight="700"
        fill="#fff"
      >
        {uiText("Heute")}
      </text>
    </g>
  );
}
export function Drawing(props: Parameters<typeof DrawingContent>[0]) {
  return (
    <g transform={localRotation(props.item)}>
      <DrawingContent {...props} />
    </g>
  );
}
function DrawingContent({
  item,
  items,
  boardId,
  arrowMarker = "arrow",
  imageBasePath,
  allowImageRetry = false,
  imageZoom = 1,
  loadImage = true,
  bareFrame = false,
}: {
  item: Item;
  items: Item[];
  boardId: string;
  arrowMarker?: string;
  imageBasePath?: string;
  allowImageRetry?: boolean;
  imageZoom?: number;
  loadImage?: boolean;
  /** Presentation slide: frame tint only, without title bar and outline. */
  bareFrame?: boolean;
}) {
  const markerId = `${arrowMarker}-${useId().replace(/:/g, "")}`;
  if (item.type === "audio" || item.type === "video")
    return <BoardMedia item={item} />;
  if (item.type === "image")
    return (
      <BoardImage
        item={item}
        boardId={boardId}
        imageBasePath={imageBasePath}
        allowRetry={allowImageRetry}
        zoom={imageZoom}
        loadWhenVisible={loadImage}
      />
    );
  // Only connectors need the unmodified original (render boxes move them).
  const original = isConnector(item)
      ? (items.find((i) => i.id === item.id) ?? item)
      : item,
    stroke = item.stroke ?? "#34564c";
  const contour = strokePaint(item);
  const shapeStroke = {
    strokeWidth: contour.width,
    strokeDasharray: contour.dash,
    strokeLinecap:
      contour.style === "dotted" ? ("round" as const) : ("butt" as const),
    strokeLinejoin: "round" as const,
  };
  const fill = item.fillStyle === "none" ? "transparent" : item.color;
  if (item.type === "table") {
    const cells = item.tableCells || [[""]];
    return (
      <foreignObject width={item.width} height={item.height}>
        <div className="board-table" style={{ borderColor: stroke }}>
          <table>
            <colgroup>
              {columnFractions(item).map((f, i) => (
                <col key={i} style={{ width: `${f * 100}%` }} />
              ))}
            </colgroup>
            <tbody>
              {cells.map((row, r) => (
                <tr
                  key={r}
                  className={r === 0 && item.tableHeader ? "head" : undefined}
                  style={{
                    height: `${100 / cells.length}%`,
                    background:
                      r === 0 && item.tableHeader ? item.color : undefined,
                  }}
                >
                  {row.map((cell, c) => (
                    <td
                      key={c}
                      style={{
                        borderColor: stroke + "55",
                        background: item.tableCellColors?.[r]?.[c] || undefined,
                      }}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </foreignObject>
    );
  }
  if (
    item.type === "frame" &&
    bareFrame &&
    !item.timeline &&
    !columnsOf(item).length
  )
    return (
      <rect
        width={item.width}
        height={item.height}
        fill={item.color}
        fillOpacity=".4"
        pointerEvents="none"
      />
    );
  if (item.type === "frame")
    return (
      <>
        <rect
          width={item.width}
          height={item.height}
          rx="6"
          fill={item.color}
          fillOpacity=".4"
          pointerEvents="none"
        />
        <rect
          width={item.width}
          height={item.height}
          rx="6"
          fill="none"
          stroke="transparent"
          strokeWidth="14"
          pointerEvents="stroke"
        />
        <rect
          width={item.width}
          height={item.height}
          rx="6"
          fill="none"
          stroke={stroke}
          strokeOpacity=".5"
          strokeWidth="1.5"
          pointerEvents="none"
        />
        <rect width={item.width} height="32" rx="6" fill={item.color} />
        <foreignObject
          x="12"
          y="6"
          width={Math.max(20, item.width - 24)}
          height="24"
          pointerEvents="none"
        >
          <div className="frame-title">{item.text || uiText("Rahmen")}</div>
        </foreignObject>
        {item.timeline && <TodayMarker frame={item} />}
        {columnsOf(item).map((column, index, all) => {
          const width = item.width / all.length,
            x = index * width;
          return (
            <g key={column.id} pointerEvents="none" className="kanban-column">
              {index > 0 && (
                <line
                  x1={x}
                  x2={x}
                  y1={KANBAN_TITLE}
                  y2={item.height}
                  stroke={stroke}
                  strokeOpacity=".25"
                />
              )}
              <rect
                x={x + 6}
                y={KANBAN_TITLE + 4}
                width={Math.max(1, width - 12)}
                height={KANBAN_HEADER - 8}
                rx="6"
                fill={stroke}
                fillOpacity=".08"
              />
              <foreignObject
                x={x + 14}
                y={KANBAN_TITLE + 8}
                width={Math.max(20, width - (item.timeline ? 28 : 64))}
                height={KANBAN_HEADER - 16}
              >
                <div className="kanban-column-title">
                  {column.title || uiText("Spalte")}
                </div>
              </foreignObject>
            </g>
          );
        })}
      </>
    );
  if (isConnector(item)) {
    const paint = connectionPaint(original);
    const route = connectorPath(original, items);
    const label = connectionLabel(original, route);
    const path = route.map((p) => `${p.x - item.x},${p.y - item.y}`).join(" ");
    return (
      <>
        <defs>
          {(["start", "end"] as const).map((end) => {
            const kind = paint[end];
            if (kind === "none") return null;
            const shape = markerShapes[kind];
            return (
              <marker
                key={end}
                id={`${markerId}-${end}`}
                markerUnits="userSpaceOnUse"
                viewBox="-24 -12 48 24"
                markerWidth="48"
                markerHeight="24"
                refX="0"
                refY="0"
                orient="auto-start-reverse"
              >
                <path
                  d={shape.path}
                  fill={shape.fill === "stroke" ? stroke : "white"}
                  stroke={kind === "arrow" ? "none" : stroke}
                  strokeWidth="1"
                />
              </marker>
            );
          })}
        </defs>
        <polyline
          points={path}
          fill="none"
          stroke="transparent"
          strokeWidth="20"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
          strokeLinejoin="round"
          pointerEvents="stroke"
        />
        <polyline
          points={path}
          fill="none"
          strokeLinejoin="round"
          stroke={stroke}
          strokeWidth={paint.strokeWidth}
          strokeDasharray={paint.dash}
          strokeLinecap={paint.strokeStyle === "dotted" ? "round" : "butt"}
          markerStart={
            paint.start !== "none" ? `url(#${markerId}-start)` : undefined
          }
          markerEnd={paint.end !== "none" ? `url(#${markerId}-end)` : undefined}
        />
        {label && (
          <g data-connection-label="true">
            <rect
              x={label.x - item.x}
              y={label.y - item.y}
              width={label.width}
              height={label.height}
              rx="6"
              fill="white"
              stroke="#c9d8ce"
            />
            <text
              fontFamily={labelFont}
              fontSize={labelSize}
              fill="#283e32"
              textAnchor="middle"
              pointerEvents="none"
            >
              {label.lines.map((line, n) => (
                <tspan
                  key={n}
                  x={label.center.x - item.x}
                  y={label.y - item.y + 24 + n * 20}
                  textLength={label.widths[n] || undefined}
                  lengthAdjust="spacingAndGlyphs"
                >
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        )}
      </>
    );
  }
  if (item.type === "pen") {
    const points = item.points ?? [{ x: 0, y: 0 }],
      path = points
        .map((p) => `${p.x * item.width},${p.y * item.height}`)
        .join(" ");
    return points.length === 1 ? (
      <circle
        cx={points[0].x * item.width}
        cy={points[0].y * item.height}
        r={contour.dotRadius}
        fill={stroke}
      />
    ) : (
      <>
        <polyline
          points={path}
          fill="none"
          stroke="transparent"
          strokeWidth="16"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
          strokeLinejoin="round"
          pointerEvents="stroke"
        />
        <polyline
          points={path}
          fill="none"
          stroke={stroke}
          strokeWidth={contour.width}
          strokeDasharray={contour.dash}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    );
  }
  return (
    <>
      {item.type === "text" ? (
        <rect width={item.width} height={item.height} fill="transparent" />
      ) : item.type === "ellipse" ? (
        <ellipse
          cx={item.width / 2}
          cy={item.height / 2}
          rx={item.width / 2}
          ry={item.height / 2}
          fill={fill}
          stroke={stroke}
          {...shapeStroke}
        />
      ) : item.type === "diamond" ? (
        <polygon
          points={`${item.width / 2},0 ${item.width},${item.height / 2} ${item.width / 2},${item.height} 0,${item.height / 2}`}
          fill={fill}
          stroke={stroke}
          {...shapeStroke}
        />
      ) : (
        <rect
          width={item.width}
          height={item.height}
          rx={item.type === "box" ? 8 : 3}
          fill={fill}
          stroke={item.type === "box" ? stroke : undefined}
          {...shapeStroke}
          className={item.type === "rectangle" ? "note-shadow" : undefined}
        />
      )}
      <foreignObject {...textBox(item)} pointerEvents="none">
        <div className="note-text-wrap">
          <div className="note-text" style={textCss(item)}>
            {textRuns(item).map((run, n) => (
              <span key={n} style={runCss(run)}>
                {run.text}
              </span>
            ))}
          </div>
        </div>
      </foreignObject>
    </>
  );
}
