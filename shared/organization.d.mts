export const projectColors: string[];
export type Project = {
  id: string;
  title: string;
  description: string;
  color: string;
  revision: number;
};
export type BoardSummary = {
  role?: string;
  canEdit?: boolean;
  id: string;
  title: string;
  updated: number;
  project_id: string | null;
  metadata_version: number;
  favorite: boolean;
};
