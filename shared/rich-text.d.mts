import type { z } from "zod";
export type TextRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
};
export const richTextSchema: z.ZodType<TextRun[]>;
export function canRichText(item: { type: string }): boolean;
export function plainText(runs: TextRun[]): string;
export function normalizeRuns(runs: TextRun[]): TextRun[];
export function textRuns(item: {
  text: string;
  richText?: TextRun[];
}): TextRun[];
export function sliceRuns(
  runs: TextRun[],
  start: number,
  end?: number,
): TextRun[];
export function styleRange(
  runs: TextRun[],
  start: number,
  end: number,
  patch: Partial<TextRun>,
): TextRun[];
export function insertRuns(
  runs: TextRun[],
  start: number,
  end: number,
  inserted: TextRun[],
): TextRun[];
export function reconcileText(
  item: { text: string; richText?: TextRun[] },
  text: string,
): TextRun[] | undefined;
export function listRange(
  runs: TextRun[],
  start: number,
  end: number,
  kind: "bullet" | "number",
): { runs: TextRun[]; start: number; end: number };
