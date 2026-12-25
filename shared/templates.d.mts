import type { Scene } from "../src/model";
export function templateScene(input: unknown): Scene;
export function cloneTemplate(
  input: unknown,
  assets: Map<string, string>,
  makeId: () => string,
): Scene;
export type TemplateInfo = {
  id: string;
  title: string;
  description: string;
  builtin: boolean;
  /** Category key of a built-in template; "custom" for team templates. */
  category?: string;
  archived: boolean;
  objectCount: number;
  imageCount: number;
  created?: number;
  revision: number;
  version?: number;
  versionNote?: string;
  versionCreated?: number;
  versionBy?: string;
};
export type TemplateVersion = {
  version: number;
  title: string;
  note: string;
  created: number;
  createdBy: string;
  objectCount: number;
  imageCount: number;
  current: boolean;
  boards: number;
};
export const builtinTemplates: (Omit<
  TemplateInfo,
  "objectCount" | "imageCount" | "revision"
> & { scene: Scene })[];
export const templateCategories: Record<string, string>;
export function createBuiltinTemplates(): typeof builtinTemplates;
