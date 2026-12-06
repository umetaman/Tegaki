import { COLOR_VALUES, PEN_SPECS, type Background, type Point, type Stroke } from "./types";

/** 筆圧 p のときの半径 */
export function radiusAt(stroke: Stroke, p: number): number {
  const spec = PEN_SPECS[stroke.pen ?? "ballpoint"];
  const w = spec.width[stroke.size];
  return ((stroke.w ?? 1) * w * (spec.minRatio + (1 - spec.minRatio) * p)) / 2;
}

/** ストロークの最大半径（外接矩形や当たり判定の余裕に使う） */
export function maxRadius(stroke: Stroke): number {
  return radiusAt(stroke, 1);
}

interface Sample {
  x: number;
  y: number;
  r: number;
}

const SAMPLE_STEP = 1.6;

/**
 * 点列を Catmull-Rom 曲線で補間して細かくサンプリングし、各サンプルの半径を求める。
 * complete=false（書いている途中）のときは書き終わりの細りを付けない。
 */
function sampleStroke(stroke: Stroke, points: Point[], complete: boolean): Sample[] {
  const spec = PEN_SPECS[stroke.pen ?? "ballpoint"];
  const n = points.length;
  const out: { x: number; y: number; p: number; d: number }[] = [];
  let dist = 0;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(n - 1, i + 2)];
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(1, Math.ceil(segLen / SAMPLE_STEP));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y = 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const prev = out[out.length - 1];
      if (prev) dist += Math.hypot(x - prev.x, y - prev.y);
      out.push({ x, y, p: p1.p + (p2.p - p1.p) * t, d: dist });
    }
  }
  const last = points[n - 1];
  const prev = out[out.length - 1];
  if (prev) dist += Math.hypot(last.x - prev.x, last.y - prev.y);
  out.push({ x: last.x, y: last.y, p: last.p, d: dist });

  const total = dist;
  return out.map((s) => {
    let r = radiusAt(stroke, s.p);
    if (spec.taperStart > 0) r *= taper(s.d / spec.taperStart);
    if (complete && spec.taperEnd > 0) r *= taper((total - s.d) / spec.taperEnd);
    return { x: s.x, y: s.y, r: Math.max(r, 0.35) };
  });
}

/** 0→1 で 0.25→1 になる緩やかな立ち上がり */
function taper(t: number): number {
  if (t >= 1) return 1;
  const u = Math.max(0, t);
  return 0.25 + 0.75 * (1 - (1 - u) * (1 - u));
}

/**
 * ストロークの形を塗りつぶし用のパスにする。
 * 各サンプルの円と、隣り合う円をつなぐ台形を1つのパスに入れて塗る（太さが変わっても継ぎ目が出ない）。
 * 円と台形の回転方向をそろえているので、重なりが抜けることはない（nonzero）。
 */
export function buildStrokePath(stroke: Stroke, points: Point[] = stroke.points, complete = true): Path2D {
  const path = new Path2D();
  if (points.length === 0) return path;
  if (points.length === 1) {
    const p = points[0];
    const r = radiusAt(stroke, p.p);
    path.moveTo(p.x + r, p.y);
    path.arc(p.x, p.y, r, 0, Math.PI * 2, true);
    return path;
  }
  const samples = sampleStroke(stroke, points, complete);
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    path.moveTo(a.x + a.r, a.y);
    path.arc(a.x, a.y, a.r, 0, Math.PI * 2, true);
    const b = samples[i + 1];
    if (!b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) continue;
    const nx = -dy / len;
    const ny = dx / len;
    path.moveTo(a.x + nx * a.r, a.y + ny * a.r);
    path.lineTo(b.x + nx * b.r, b.y + ny * b.r);
    path.lineTo(b.x - nx * b.r, b.y - ny * b.r);
    path.lineTo(a.x - nx * a.r, a.y - ny * a.r);
    path.closePath();
  }
  return path;
}

const pathCache = new WeakMap<Stroke, Path2D>();

/** 確定したストロークのパス（ストロークは不変なのでキャッシュする） */
function strokePath(stroke: Stroke): Path2D {
  let p = pathCache.get(stroke);
  if (!p) {
    p = buildStrokePath(stroke);
    pathCache.set(stroke, p);
  }
  return p;
}

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  if (stroke.points.length === 0) return;
  ctx.fillStyle = COLOR_VALUES[stroke.color];
  ctx.fill(strokePath(stroke), "nonzero");
}

/** 書いている途中のストローク（tip はペン先までの未確定の点。予測点を含む） */
export function drawLiveStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, tip: Point[]) {
  const points = tip.length > 0 ? [...stroke.points, ...tip] : stroke.points;
  if (points.length === 0) return;
  ctx.fillStyle = COLOR_VALUES[stroke.color];
  ctx.fill(buildStrokePath(stroke, points, false), "nonzero");
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const boundsCache = new WeakMap<Stroke, Bounds>();

/** ストロークの外接矩形（線幅込み）。ストロークは不変として扱うのでキャッシュする */
export function strokeBounds(stroke: Stroke): Bounds {
  const cached = boundsCache.get(stroke);
  if (cached) return cached;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of stroke.points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = maxRadius(stroke) + 2;
  const b = { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  boundsCache.set(stroke, b);
  return b;
}

const GRID = 40;

/**
 * 無制限キャンバスの背景（白 + 方眼／ドット）。ctx はページ座標に変換済みであること。
 * scale は表示倍率（縮小時は線が詰まりすぎないよう間引く）
 */
export function drawBackground(ctx: CanvasRenderingContext2D, bg: Background, visible: Bounds, scale: number) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(visible.minX, visible.minY, visible.maxX - visible.minX, visible.maxY - visible.minY);
  if (bg === "plain") return;

  let step = GRID;
  while (step * scale < 14) step *= 2;
  const x0 = Math.floor(visible.minX / step) * step;
  const y0 = Math.floor(visible.minY / step) * step;

  if (bg === "grid") {
    ctx.strokeStyle = "#e3e8ef";
    ctx.lineWidth = 1 / scale;
    ctx.beginPath();
    for (let x = x0; x <= visible.maxX; x += step) {
      ctx.moveTo(x, visible.minY);
      ctx.lineTo(x, visible.maxY);
    }
    for (let y = y0; y <= visible.maxY; y += step) {
      ctx.moveTo(visible.minX, y);
      ctx.lineTo(visible.maxX, y);
    }
    ctx.stroke();
  } else {
    ctx.fillStyle = "#c9d1dc";
    const d = 2 / scale;
    for (let x = x0; x <= visible.maxX; x += step) {
      for (let y = y0; y <= visible.maxY; y += step) {
        ctx.fillRect(x - d / 2, y - d / 2, d, d);
      }
    }
  }
}
