export const auditActions: Record<string, string>;
export const auditFields: Record<string, string>;
export const auditRetentionDays: number;
export type GuestAuditState = {
  label: string;
  role: "viewer" | "commenter" | "editor";
  expires: number;
};
export type GuestAuditDetails = {
  teamId: string;
  teamName: string;
  boardId: string;
  boardTitle: string;
  before?: GuestAuditState;
  after?: GuestAuditState;
};
export type AuditEntry = {
  id: string;
  created: number;
  action: string;
  actor_id: string;
  actor_name: string;
  target_id: string;
  target_name: string;
  fields: string[];
  guest_details: GuestAuditDetails | null;
};
export type AuditPage = {
  entries: AuditEntry[];
  next: string | null;
  retentionDays: number;
};
