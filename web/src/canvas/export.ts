import { drawStroke, strokeBounds } from "./render";
import type { Stroke } from "./types";

const MAX_LONG_SIDE = 1568;
const MAX_UPSCALE = 2;
const MARGIN = 24;

/**
 * ページのストロークを白背景の PNG（data URL）にする。
 * 余白はトリミングし（少しマージンを残す）、長辺が 1568px を超える場合は縮小する。
 * 小さく書いたメモは読み取りやすいよう最大 2 倍まで拡大する。
 */
export function exportStrokesToPng(strokes: Stroke[]): string | null {
  if (strokes.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of strokes) {
    const b = strokeBounds(s);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  minX -= MARGIN;
  minY -= MARGIN;
  maxX += MARGIN;
  maxY += MARGIN;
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
  for (const s of strokes) drawStroke(ctx, s);
  return canvas.toDataURL("image/png");
}
