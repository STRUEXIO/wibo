export type AccessRole = "owner" | "editor" | "commenter" | "viewer";
export type BoardCapabilities = {
  content: boolean;
  comments: boolean;
  files: boolean;
  workshop: boolean;
};
export const capabilityLabels: Record<keyof BoardCapabilities, string>;
export function boardCapabilities(
  role: string | null | undefined,
  custom?: BoardCapabilities | null,
): BoardCapabilities;
export const roleNames: Record<AccessRole | "none", string>;
export function canEdit(role: string | null | undefined): boolean;
export function canComment(role: string | null | undefined): boolean;
export function effectiveBoardRole(
  teamRole: string | null | undefined,
  override?: string | null,
): AccessRole | null;
