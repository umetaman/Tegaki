import { strokeBounds, widthAt } from "./render";
import type { Point, Stroke } from "./types";

function distToSegmentSq(px: number, py: number, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - a.x) * dx + (py - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = a.x + t * dx - px;
  const cy = a.y + t * dy - py;
  return cx * cx + cy * cy;
}

/** 点 (x, y) から半径 radius 以内にかかるストロークか */
export function strokeHit(stroke: Stroke, x: number, y: number, radius: number): boolean {
  const b = strokeBounds(stroke);
  if (x < b.minX - radius || x > b.maxX + radius || y < b.minY - radius || y > b.maxY + radius) {
    return false;
  }
  const pts = stroke.points;
  if (pts.length === 1) {
    const r = radius + widthAt(stroke.size, pts[0].p) / 2;
    const dx = pts[0].x - x;
    const dy = pts[0].y - y;
    return dx * dx + dy * dy <= r * r;
  }
  for (let i = 1; i < pts.length; i++) {
    const r = radius + widthAt(stroke.size, pts[i].p) / 2;
    if (distToSegmentSq(x, y, pts[i - 1], pts[i]) <= r * r) return true;
  }
  return false;
}
