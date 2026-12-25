export const canRotate = (item) =>
  ["rectangle", "text", "ellipse", "box", "diamond", "image", "pen"].includes(
    item.type,
  ) &&
  !item.mindmapRoot &&
  !item.mindmapParent;
export const normalizeAngle = (angle) =>
  (((Math.round(angle * 10) / 10) % 360) + 360) % 360;
export function rotatePoint(point, center, degrees) {
  const a = (degrees * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return {
    x: center.x + (point.x - center.x) * c - (point.y - center.y) * s,
    y: center.y + (point.x - center.x) * s + (point.y - center.y) * c,
  };
}
export const centerOf = (box) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});
export function visualBox(box) {
  if (!box.rotation) return box;
  const a = (box.rotation * Math.PI) / 180;
  const width =
    Math.abs(box.width * Math.cos(a)) + Math.abs(box.height * Math.sin(a));
  const height =
    Math.abs(box.width * Math.sin(a)) + Math.abs(box.height * Math.cos(a));
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  };
}
export const localRotation = (item) =>
  item.rotation
    ? `rotate(${item.rotation} ${item.width / 2} ${item.height / 2})`
    : undefined;
