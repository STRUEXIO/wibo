export const canEdit = (role) => role === "owner" || role === "editor";
export const canComment = (role) => canEdit(role) || role === "commenter";
export const capabilityLabels = {
  content: "Boardinhalte bearbeiten",
  comments: "Kommentieren",
  files: "Dateien verwalten",
  workshop: "Workshops steuern",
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
  owner: "Besitzer",
  editor: "Bearbeiten",
  commenter: "Kommentieren",
  viewer: "Ansehen",
  none: "Kein Zugriff",
};
export function effectiveBoardRole(teamRole, override) {
  if (!teamRole) return null;
  if (teamRole === "owner") return "owner";
  const role = override ?? teamRole;
  return ["viewer", "commenter", "editor"].includes(role) ? role : null;
}
