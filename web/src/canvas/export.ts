import { drawStroke, strokeBounds, type Bounds } from "./render";
import type { Stroke } from "./types";

const MAX_LONG_SIDE = 1568;
const MAX_UPSCALE = 2;
const MARGIN = 24;

/**
 * ページのストロークを白背景の PNG（data URL）にする。
 * 余白はトリミングし（少しマージンを残す）、長辺が 1568px を超える場合は縮小する。
 * 小さく書いたメモは読み取りやすいよう最大 2 倍まで拡大する。
 * region を渡すと、その四角の中だけを切り抜く（はみ出した線は枠で切る）。中に何もなければ null。
 */
export function exportStrokesToPng(strokes: Stroke[], region?: Bounds | null): string | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const inside: Stroke[] = [];
  for (const s of strokes) {
    const b = strokeBounds(s);
    if (region && (b.maxX < region.minX || b.minX > region.maxX || b.maxY < region.minY || b.minY > region.maxY)) continue;
    inside.push(s);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  if (inside.length === 0) return null;
  minX -= MARGIN;
  minY -= MARGIN;
  maxX += MARGIN;
  maxY += MARGIN;
  if (region) {
    minX = Math.max(minX, region.minX);
    minY = Math.max(minY, region.minY);
    maxX = Math.min(maxX, region.maxX);
    maxY = Math.min(maxY, region.maxY);
  }
  const w = maxX - minX;
  const h = maxY - minY;
  const scale = Math.min(MAX_UPSCALE, MAX_LONG_SIDE / Math.max(w, h));

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, -minX * scale, -minY * scale);
  if (region) {
    ctx.beginPath();
    ctx.rect(region.minX, region.minY, region.maxX - region.minX, region.maxY - region.minY);
    ctx.clip();
  }
  for (const s of inside) drawStroke(ctx, s);
  return canvas.toDataURL("image/png");
}
