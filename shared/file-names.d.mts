import type { ZodType } from "zod";
export const fileStem: ZodType<string>;
export const fileRenameInput: ZodType<{ stem: string; revision: number }>;
export function fileNameParts(name: string): {
  stem: string;
  extension: string;
};
export function renamedFileName(previous: string, stem: string): string;
