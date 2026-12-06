import { strokeBounds } from "./render";
import type { Stroke } from "./types";

/**
 * コピー・ストックしたストロークのかたまり。座標は外接矩形の左上が (0, 0) になるようにそろえてある
 * （貼り付け先の位置に平行移動して使う）。
 */
export interface StrokeSnippet {
  strokes: Stroke[];
  width: number;
  height: number;
}

/** 元の位置（外接矩形の左上）つき。複製でそばに置くときに使う */
export interface PositionedSnippet extends StrokeSnippet {
  x: number;
  y: number;
}

const newStrokeId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function translate(st: Stroke, dx: number, dy: number, id = st.id): Stroke {
  return { ...st, id, points: st.points.map((p) => ({ x: p.x + dx, y: p.y + dy, p: p.p })) };
}

/** 選んだストロークを、左上が原点のかたまりにする */
export function toSnippet(strokes: Stroke[]): PositionedSnippet | null {
  if (strokes.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of strokes) {
    const b = strokeBounds(s);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  return {
    strokes: strokes.map((s) => translate(s, -minX, -minY)),
    width: maxX - minX,
    height: maxY - minY,
    x: minX,
    y: minY,
  };
}

/** かたまりを、中心が (cx, cy) に来るように置く（id は新しく振り直す） */
export function placeSnippet(snippet: StrokeSnippet, cx: number, cy: number): Stroke[] {
  const dx = cx - snippet.width / 2;
  const dy = cy - snippet.height / 2;
  return snippet.strokes.map((s) => translate(s, dx, dy, newStrokeId()));
}
