import { uiText } from "./i18n.mjs";
import { z } from "zod";

export const fileStem = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .refine(
    (value) =>
      !/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f]/u.test(value) &&
      !value.endsWith("."),
    { error: () => uiText("Ungültiger Dateiname.") },
  );
export const fileRenameInput = z
  .object({
    stem: fileStem,
    revision: z.number().int().min(0).max(2147483646),
  })
  .strict();

export function fileNameParts(name) {
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1
    ? { stem: name.slice(0, dot), extension: name.slice(dot) }
    : { stem: name, extension: "" };
}

export function renamedFileName(previous, stem) {
  const extension = fileNameParts(previous).extension;
  const name = fileStem.parse(stem) + extension;
  if (name.length > 180 || fileNameParts(name).extension !== extension)
    throw new Error(
      uiText("Maximal 180 Zeichen einschließlich unveränderter Dateiendung."),
    );
  return name;
}
