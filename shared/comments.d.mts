import type { ZodType } from "zod";
export type CommentMessage = {
  id: string;
  body: string;
  author: string;
  createdAt: number;
  authorKey?: string;
  version?: number;
  editedAt?: number;
  mentions?: string[];
};
export type CommentThread = {
  id: string;
  objectId: string | null;
  anchor: { x: number; y: number } | null;
  version: number;
  resolved: boolean;
  createdAt: number;
  updatedAt: number;
  messages: CommentMessage[];
};
export type CommentState = { revision: number; threads: CommentThread[] };
export type CommentCommand =
  | {
      action: "create";
      id: string;
      objectId: string | null;
      body: string;
      mentions?: string[];
    }
  | {
      action: "reply";
      threadId: string;
      id: string;
      body: string;
      mentions?: string[];
    }
  | {
      action: "edit";
      threadId: string;
      messageId: string;
      version: number;
      body: string;
      mentions?: string[];
    }
  | { action: "resolve"; threadId: string; version: number; resolved: boolean };
export const commentCommand: ZodType<CommentCommand>;
export function emptyComments(): CommentState;
export function changeComments(
  state: CommentState,
  input: CommentCommand,
  items: {
    id: string;
    isDeleted: boolean;
    x: number;
    y: number;
    width: number;
    height: number;
  }[],
  now: number,
  author: string,
  authorKey?: string,
): CommentState;
