import { z } from "zod";
import { projectColors } from "./project-colors.mjs";
export { projectColors } from "./project-colors.mjs";
export const projectInput = z
  .object({
    title: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500),
    color: z.enum(projectColors),
  })
  .strict();
export const projectUpdate = projectInput.extend({
  revision: z.number().int().nonnegative(),
});
export const boardOrganization = z
  .object({
    title: z.string().trim().min(1).max(120),
    projectId: z.uuid().nullable(),
    revision: z.number().int().nonnegative(),
  })
  .strict();
