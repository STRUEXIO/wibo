import {
  memo,
  type KeyboardEvent,
  type MouseEvent,
  type MutableRefObject,
} from "react";
import { Drawing } from "./Drawing";
import { labels } from "./geometry";
import type { Item } from "./model";
import { tableText } from "./table";
import { localRotation } from "../shared/rotation.mjs";

export type BoardItemActions = {
  keyDown: (event: KeyboardEvent<SVGGElement>, item: Item) => void;
  doubleClick: (item: Item, event?: MouseEvent<SVGGElement>) => void;
};
export const noItems: Item[] = [];

/**
 * One object on the canvas. Memoized: live cursors, other people's edits and
 * panning re-render only the objects whose own data or state changed. Event
 * handlers come through a ref so they always see the current editor state.
 */
export const BoardItem = memo(function BoardItem({
  item,
  items,
  boardId,
  selected,
  faded,
  zoom,
  allowImageRetry,
  loadImage,
  actions,
}: {
  item: Item;
  items: Item[];
  boardId: string;
  selected: boolean;
  faded: boolean;
  zoom: number;
  allowImageRetry: boolean;
  loadImage: boolean;
  actions: MutableRefObject<BoardItemActions>;
}) {
  return (
    <g
      data-item={item.id}
      opacity={faded ? 0.25 : undefined}
      transform={`translate(${item.x},${item.y})`}
      tabIndex={0}
      role="button"
      aria-pressed={selected}
      aria-label={
        item.type === "table"
          ? `${labels.table}: ${tableText(item).slice(0, 200) || "leer"}`
          : item.text || labels[item.type]
      }
      onKeyDown={(e) => actions.current.keyDown(e, item)}
      onDoubleClick={(e) => actions.current.doubleClick(item, e)}
    >
      <Drawing
        item={item}
        items={items}
        boardId={boardId}
        allowImageRetry={allowImageRetry}
        imageZoom={zoom}
        loadImage={loadImage}
      />
      {selected && (
        <rect
          transform={localRotation(item)}
          x="-3"
          y="-3"
          width={item.width + 6}
          height={item.height + 6}
          fill="none"
          pointerEvents="none"
          stroke="#277260"
          strokeWidth={2 / zoom}
        />
      )}
    </g>
  );
});
