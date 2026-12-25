import type { ZodType } from "zod";
export type TemplateMetadataInput = {
  title: string;
  description: string;
  revision: number;
};
export type TemplatePatchInput =
  TemplateMetadataInput | { archived: boolean; revision?: number };
export const templateMetadataInput: ZodType<TemplateMetadataInput>;
export const templatePatchInput: ZodType<TemplatePatchInput>;
export function changeTemplateMetadata<
  T extends {
    title: string;
    description: string;
    archived: boolean;
    builtin?: boolean;
    revision?: number;
  },
>(previous: T, input: TemplatePatchInput): T;
