import type { Point, Stroke } from "./types";

/**
 * IndexedDB に保存するときのストロークの形。
 * 点を {x, y, p} のオブジェクトのまま保存すると、点の数だけオブジェクトを複製するため、
 * たくさん書いたキャンバスでは保存のたびに画面が止まる（25 万点で 0.1 秒、iPad ではもっと）。
 * x, y, p を順に並べた Float32Array にすると、複製はメモリのコピーだけで済む。
 */
export interface StoredStroke extends Omit<Stroke, "points"> {
  /** x0, y0, p0, x1, y1, p1, ... */
  pts: Float32Array;
}

/** ストロークは確定後に変更しないので、変換結果をキャッシュする（保存のたびに作り直さない） */
const encoded = new WeakMap<Stroke, StoredStroke>();

export function encodeStroke(stroke: Stroke): StoredStroke {
  const cached = encoded.get(stroke);
  if (cached) return cached;
  const { points, ...rest } = stroke;
  const pts = new Float32Array(points.length * 3);
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    pts[i * 3] = p.x;
    pts[i * 3 + 1] = p.y;
    pts[i * 3 + 2] = p.p;
  }
  const out: StoredStroke = { ...rest, pts };
  encoded.set(stroke, out);
  return out;
}

/** 保存されていた形からストロークに戻す（点がオブジェクトのままの古いデータもそのまま読む） */
export function decodeStroke(stored: StoredStroke | Stroke): Stroke {
  if (!("pts" in stored)) return stored;
  const { pts, ...rest } = stored;
  const points: Point[] = new Array(pts.length / 3);
  for (let i = 0; i < points.length; i++) points[i] = { x: pts[i * 3], y: pts[i * 3 + 1], p: pts[i * 3 + 2] };
  const stroke: Stroke = { ...rest, points };
  encoded.set(stroke, stored);
  return stroke;
}
