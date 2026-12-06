import {
  COLOR_VALUES,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  SIZE_VALUES,
  type Background,
  type Point,
  type Stroke,
} from "./types";

/** 筆圧から線の太さを求める */
export function widthAt(size: Stroke["size"], p: number): number {
  const base = SIZE_VALUES[size];
  return base * (0.35 + 1.0 * Math.pow(p, 0.8));
}

const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * i 番目の点を制御点とする区間（mid(i-1,i) → mid(i,i+1)）を描く。
 * 端点は点そのものを使う。区間ごとに太さを変えて筆圧を表現する。
 */
export function drawSegment(ctx: CanvasRenderingContext2D, stroke: Stroke, i: number, isLast: boolean) {
  const pts = stroke.points;
  const cur = pts[i];
  const prev = pts[i - 1] ?? cur;
  const next = pts[i + 1];
  const start = i === 0 ? cur : mid(prev, cur);
  const end = isLast || !next ? cur : mid(cur, next);
  ctx.lineWidth = widthAt(stroke.size, cur.p);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.quadraticCurveTo(cur.x, cur.y, end.x, end.y);
  ctx.stroke();
}

export function applyStrokeStyle(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  ctx.strokeStyle = COLOR_VALUES[stroke.color];
  ctx.fillStyle = COLOR_VALUES[stroke.color];
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
}

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const pts = stroke.points;
  if (pts.length === 0) return;
  applyStrokeStyle(ctx, stroke);
  if (pts.length === 1) {
    // 点（タップ）
    const r = widthAt(stroke.size, pts[0].p) / 2;
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  for (let i = 0; i < pts.length; i++) {
    drawSegment(ctx, stroke, i, i === pts.length - 1);
  }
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
  const pad = SIZE_VALUES[stroke.size] * 1.5;
  const b = { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  boundsCache.set(stroke, b);
  return b;
}

const GRID = 40;

/** ページ背景（白 + 方眼／ドット）。ctx はページ座標に変換済みであること */
export function drawPageBackground(ctx: CanvasRenderingContext2D, bg: Background, visible: Bounds) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  if (bg === "plain") return;

  const x0 = Math.max(0, Math.floor(visible.minX / GRID) * GRID);
  const y0 = Math.max(0, Math.floor(visible.minY / GRID) * GRID);
  const x1 = Math.min(PAGE_WIDTH, visible.maxX);
  const y1 = Math.min(PAGE_HEIGHT, visible.maxY);

  if (bg === "grid") {
    ctx.strokeStyle = "#e3e8ef";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = x0; x <= x1; x += GRID) {
      ctx.moveTo(x, Math.max(0, visible.minY));
      ctx.lineTo(x, y1);
    }
    for (let y = y0; y <= y1; y += GRID) {
      ctx.moveTo(Math.max(0, visible.minX), y);
      ctx.lineTo(x1, y);
    }
    ctx.stroke();
  } else {
    ctx.fillStyle = "#c9d1dc";
    for (let x = x0; x <= x1; x += GRID) {
      for (let y = y0; y <= y1; y += GRID) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }
  }
}
