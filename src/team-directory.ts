export type TeamRole = "owner" | "editor" | "commenter" | "viewer";
export type TeamMember = {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  disabled: boolean;
  revision: string;
};
const compare = new Intl.Collator("de", { numeric: true, sensitivity: "base" });
const text = (value: string) =>
  value.normalize("NFC").toLocaleLowerCase("de-DE");
export function teamMemberResults(
  members: TeamMember[],
  query: string,
  role: string,
  status: string,
) {
  const words = text(query).trim().split(/\s+/).filter(Boolean);
  return members
    .filter(
      (m) =>
        (role === "all" || m.role === role) &&
        (status === "all" ||
          (status === "disabled" ? m.disabled : !m.disabled)) &&
        words.every((w) => text(`${m.name} ${m.email}`).includes(w)),
    )
    .sort(
      (a, b) =>
        compare.compare(a.name, b.name) ||
        compare.compare(a.email, b.email) ||
        a.id.localeCompare(b.id),
    );
}
