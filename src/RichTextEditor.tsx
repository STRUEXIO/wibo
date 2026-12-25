import { uiText } from "../shared/i18n.mjs";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  RemoveFormatting,
} from "lucide-react";
import {
  textRuns,
  normalizeRuns,
  plainText,
  styleRange,
  sliceRuns,
  insertRuns,
  listRange,
  richTextSchema,
  type TextRun,
} from "../shared/rich-text.mjs";
import { writeRuns } from "./rich-text";
import { textFormat } from "./text-format";
import type { Item } from "./model";

/** Safe structured runs; pasted HTML is never inserted or persisted. */
export function RichTextEditor({
  item,
  inputRef,
  onChange,
}: {
  item: Item;
  inputRef: RefObject<HTMLDivElement | null>;
  onChange: (text: string, runs: TextRun[]) => void;
}) {
  const runs = useRef(textRuns(item));
  const selection = useRef({ start: 0, end: 0 });
  const history = useRef<TextRun[][]>([structuredClone(runs.current)]);
  const cursor = useRef(0);
  const [message, setMessage] = useState("");
  const [range, setRange] = useState(selection.current);
  const callbacks = useRef(onChange);
  callbacks.current = onChange;
  const base = textFormat(item);
  function rememberSelection() {
    const node = inputRef.current,
      s = window.getSelection();
    if (
      !node ||
      !s?.rangeCount ||
      !node.contains(s.anchorNode) ||
      !node.contains(s.focusNode)
    )
      return;
    const r = s.getRangeAt(0),
      before = r.cloneRange();
    before.selectNodeContents(node);
    before.setEnd(r.startContainer, r.startOffset);
    const start = plainText(readNodes(before.cloneContents())).length;
    selection.current = {
      start,
      end: start + plainText(readNodes(r.cloneContents())).length,
    };
    setRange({ ...selection.current });
  }
  function restore(start: number, end = start) {
    const node = inputRef.current;
    if (!node) return;
    node.focus();
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    if (!nodes.length) {
      node.append(document.createTextNode(""));
      nodes.push(node.firstChild as Text);
    }
    function point(offset: number): [Node, number] {
      for (const n of nodes) {
        if (offset <= n.length) return [n, offset];
        offset -= n.length;
      }
      return [nodes.at(-1)!, nodes.at(-1)!.length];
    }
    const r = document.createRange();
    r.setStart(...point(start));
    r.setEnd(...point(end));
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
    selection.current = { start, end };
    setRange({ start, end });
  }
  function publish(
    next: TextRun[],
    start: number,
    end = start,
    render = true,
    record = true,
  ) {
    next = normalizeRuns(next);
    if (!richTextSchema.safeParse(next).success) {
      setMessage(
        uiText("Höchstens 5.000 Zeichen. Die letzte Eingabe wurde nicht übernommen."),
      );
      writeRuns(inputRef.current!, runs.current);
      restore(Math.min(start, plainText(runs.current).length));
      return;
    }
    setMessage("");
    if (record && JSON.stringify(next) !== JSON.stringify(runs.current)) {
      history.current = history.current.slice(0, cursor.current + 1);
      history.current.push(structuredClone(next));
      if (history.current.length > 100) history.current.shift();
      cursor.current = history.current.length - 1;
    }
    runs.current = next;
    callbacks.current(plainText(next), next);
    if (render) {
      writeRuns(inputRef.current!, next);
      restore(start, end);
    }
  }
  useEffect(() => {
    writeRuns(inputRef.current!, runs.current);
    restore(0, plainText(runs.current).length);
    document.addEventListener("selectionchange", rememberSelection);
    return () =>
      document.removeEventListener("selectionchange", rememberSelection);
  }, []);
  function readNodes(root: Node): TextRun[] {
    const next: TextRun[] = [];
    function walk(node: Node, style: Omit<TextRun, "text"> = {}) {
      if (node.nodeType === Node.TEXT_NODE) {
        next.push({ text: node.textContent || "", ...style });
        return;
      }
      if (!(node instanceof HTMLElement)) return;
      if (node.tagName === "BR") {
        if (node.nextSibling || node.previousSibling)
          next.push({ text: "\n", ...style });
        return;
      }
      const current = { ...style };
      if (node.style.fontWeight)
        current.bold =
          Number(node.style.fontWeight) >= 600 ||
          node.style.fontWeight === "bold";
      if (node.style.fontStyle)
        current.italic = node.style.fontStyle === "italic";
      if (node.style.textDecoration)
        current.underline = node.style.textDecoration.includes("underline");
      if (node.style.color) {
        const rgb = node.style.color.match(/\d+/g);
        if (rgb?.length === 3)
          current.color =
            "#" +
            rgb.map((n) => Number(n).toString(16).padStart(2, "0")).join("");
      }
      const block = ["DIV", "P", "LI"].includes(node.tagName);
      if (block && next.length && !next.at(-1)!.text.endsWith("\n"))
        next.push({ text: "\n", ...style });
      for (const child of node.childNodes) walk(child, current);
      if (block && node.nextSibling && !next.at(-1)?.text.endsWith("\n"))
        next.push({ text: "\n", ...style });
    }
    for (const child of root.childNodes) walk(child);
    return normalizeRuns(next);
  }
  function read() {
    rememberSelection();
    publish(
      readNodes(inputRef.current!),
      selection.current.start,
      selection.current.end,
      false,
    );
  }
  function format(patch: Partial<TextRun>) {
    rememberSelection();
    const { start, end } = selection.current;
    const a = start === end ? 0 : start,
      b = start === end ? plainText(runs.current).length : end;
    publish(styleRange(runs.current, a, b, patch), a, b);
  }
  function toggle(key: "bold" | "italic" | "underline") {
    const { start, end } = selection.current;
    const selected = sliceRuns(
      runs.current,
      start === end ? 0 : start,
      start === end ? Infinity : end,
    );
    const fallback =
      key === "bold"
        ? base.fontWeight === 700
        : key === "italic"
          ? base.fontStyle === "italic"
          : false;
    format({ [key]: !selected.every((r) => r[key] ?? fallback) });
  }
  function insert(text: string) {
    rememberSelection();
    const { start, end } = selection.current;
    const style =
      sliceRuns(runs.current, Math.max(0, start - 1), Math.max(1, start))[0] ||
      {};
    publish(
      insertRuns(runs.current, start, end, [{ ...style, text }]),
      start + text.length,
    );
  }
  function list(kind: "bullet" | "number") {
    const {
      runs: next,
      start,
      end,
    } = listRange(
      runs.current,
      selection.current.start,
      selection.current.end,
      kind,
    );
    publish(next, start, end);
  }
  return (
    <div
      className="rich-text-editor"
      onCopy={(e) => e.stopPropagation()}
      onCut={(e) => e.stopPropagation()}
    >
      <div
        className="rich-text-toolbar"
        role="toolbar"
        aria-label={uiText("Textauswahl formatieren")}
      >
        {(
          [
            ["bold", uiText("Fett"), Bold],
            ["italic", uiText("Kursiv"), Italic],
            ["underline", uiText("Unterstrichen"), Underline],
          ] as const
        ).map(([key, title, Icon]) => (
          <button
            key={key}
            type="button"
            title={title}
            aria-label={title}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => toggle(key)}
          >
            <Icon size={18} />
          </button>
        ))}
        <label title={uiText("Textfarbe")} className="rich-text-color">
          <span className="visually-hidden">{uiText("Textfarbe")}</span>
          <input
            aria-label={uiText("Textfarbe der Auswahl")}
            type="color"
            defaultValue={base.textColor}
            onChange={(e) => format({ color: e.target.value })}
          />
        </label>
        <button
          type="button"
          title={uiText("Aufzählung")}
          aria-label={uiText("Aufzählung")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => list("bullet")}
        >
          <List size={18} />
        </button>
        <button
          type="button"
          title={uiText("Nummerierung")}
          aria-label={uiText("Nummerierung")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => list("number")}
        >
          <ListOrdered size={18} />
        </button>
        <button
          type="button"
          title={uiText("Teilformatierung entfernen")}
          aria-label={uiText("Teilformatierung entfernen")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            format({
              bold: undefined,
              italic: undefined,
              underline: undefined,
              color: undefined,
            })
          }
        >
          <RemoveFormatting size={18} />
        </button>
      </div>
      <div
        ref={inputRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label={uiText("Text")}
        aria-multiline="true"
        className="rich-text-input"
        style={{
          fontWeight: base.fontWeight,
          fontStyle: base.fontStyle,
          color: base.textColor,
          background: item.type === "rectangle" ? item.color : "#ffffff",
        }}
        onInput={(e) => {
          if (!(e.nativeEvent as InputEvent).isComposing) read();
        }}
        onCompositionEnd={read}
        onPaste={(e) => {
          e.preventDefault();
          e.stopPropagation();
          insert(e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n"));
        }}
        onDrop={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          const mod = e.ctrlKey || e.metaKey,
            key = e.key.toLowerCase();
          if (mod && ["b", "i", "u"].includes(key)) {
            e.preventDefault();
            e.stopPropagation();
            toggle(key === "b" ? "bold" : key === "i" ? "italic" : "underline");
          } else if (mod && ["z", "y"].includes(key)) {
            e.preventDefault();
            e.stopPropagation();
            cursor.current = Math.max(
              0,
              Math.min(
                history.current.length - 1,
                cursor.current + (key === "y" || e.shiftKey ? 1 : -1),
              ),
            );
            const next = history.current[cursor.current];
            publish(next, plainText(next).length, undefined, true, false);
          } else if (e.key === "Enter" && !mod && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            insert("\n");
          }
        }}
      />
      <small>
        {range.start === range.end
          ? uiText("Ohne Markierung gilt die Formatierung für den gesamten Text.")
          : uiText("Formatierung gilt für den markierten Text.")}
      </small>
      {message && (
        <p className="error" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
