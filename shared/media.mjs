export const mediaLimit = 250 * 1024 * 1024;
export const mediaTypes = {
  "audio/mpeg": ["mp3"],
  "audio/wav": ["wav"],
  "audio/ogg": ["ogg", "oga"],
  "audio/mp4": ["m4a"],
  "video/mp4": ["mp4", "m4v"],
  "video/webm": ["webm"],
  "audio/webm": ["webm"],
};
export const isMedia = (item) =>
  item?.type === "audio" || item?.type === "video";
export const isAssetItem = (item) => item?.type === "image" || isMedia(item);
export function mediaFileType(name, kind) {
  const ext = name.split(".").at(-1)?.toLowerCase();
  return Object.entries(mediaTypes).find(
    ([type, extensions]) =>
      type.startsWith(kind + "/") && extensions.includes(ext),
  )?.[0];
}
export function mediaMatches(item, type) {
  return item.type === "image"
    ? type === "image/webp"
    : isMedia(item) && !!mediaTypes[type] && type.startsWith(item.type + "/");
}
