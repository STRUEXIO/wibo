import { uiText } from "./i18n.mjs";
export const canEdit = (role) => role === "owner" || role === "editor";
export const canComment = (role) => canEdit(role) || role === "commenter";
export const capabilityLabels = {
  get content() { return uiText("Boardinhalte bearbeiten"); },
  get comments() { return uiText("Kommentieren"); },
  get files() { return uiText("Dateien verwalten"); },
  get workshop() { return uiText("Workshops steuern"); },
};
export function boardCapabilities(role, custom = null) {
  const readable = ["owner", "editor", "commenter", "viewer"].includes(role);
  const defaults = {
    content: canEdit(role),
    comments: canComment(role),
    files: canEdit(role),
    workshop: canEdit(role),
  };
  return Object.fromEntries(
    Object.keys(defaults).map((key) => [
      key,
      readable &&
        (role === "owner"
          ? true
          : custom
            ? custom[key] === true
            : defaults[key]),
    ]),
  );
}
export const roleNames = {
  get owner() { return uiText("Besitzer"); },
  get editor() { return uiText("Bearbeiten"); },
  get commenter() { return uiText("Kommentieren"); },
  get viewer() { return uiText("Ansehen"); },
  get none() { return uiText("Kein Zugriff"); },
};
export function effectiveBoardRole(teamRole, override) {
  if (!teamRole) return null;
  if (teamRole === "owner") return "owner";
  const role = override ?? teamRole;
  return ["viewer", "commenter", "editor"].includes(role) ? role : null;
}
