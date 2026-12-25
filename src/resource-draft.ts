export type ResourceKind = "board" | "team" | "user";
export type ResourceDraft = {
  name: string;
  email: string;
  password: string;
  projectId: string;
};
export function resourceDraft(projectId = ""): ResourceDraft {
  return { name: "", email: "", password: "", projectId };
}
export function resourceDirty(
  kind: ResourceKind,
  draft: ResourceDraft,
  initialProject: string,
) {
  return Boolean(
    draft.name ||
    (kind === "user" && (draft.email || draft.password)) ||
    (kind === "board" && draft.projectId !== initialProject),
  );
}
export function resourcePayload(kind: ResourceKind, draft: ResourceDraft) {
  if (kind === "board")
    return { title: draft.name.trim(), projectId: draft.projectId || null };
  if (kind === "team") return { name: draft.name.trim() };
  return {
    name: draft.name.trim(),
    email: draft.email.trim().toLowerCase(),
    password: draft.password,
  };
}
