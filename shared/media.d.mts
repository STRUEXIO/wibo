export const mediaLimit: number;
export const mediaTypes: Record<string, string[]>;
export function isMedia(item: { type: string } | undefined): boolean;
export function isAssetItem(item: { type: string } | undefined): boolean;
export function mediaFileType(name: string, kind: string): string | undefined;
export function mediaMatches(
  item: { type: string },
  type: string | undefined,
): boolean;
