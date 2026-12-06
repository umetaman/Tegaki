import { COLOR_VALUES, MARKER_VALUES, PEN_SPECS, type MarkerColor, type PenColor, type Background, type Point, type Stroke } from "./types";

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

const SAMPLE_STEP = 0.9;
/** 太さの揺れをならす範囲（サンプル数、片側） */
const RADIUS_SMOOTH = 4;

/**
 * 点列を centripetal Catmull-Rom 曲線で補間して細かくサンプリングし、各サンプルの半径を求める。
 * centripetal にすると、点の間隔がばらばらでも角（カスプ）や行き過ぎが出ない。
 * complete=false（書いている途中）のときは書き終わりの細りを付けない。
 */
function sampleStroke(stroke: Stroke, points: Point[], complete: boolean): Sample[] {
  const spec = PEN_SPECS[stroke.pen ?? "ballpoint"];
  const n = points.length;
  const out: { x: number; y: number; p: number; d: number }[] = [];
  let dist = 0;
  const push = (x: number, y: number, p: number) => {
    const prev = out[out.length - 1];
    if (prev) dist += Math.hypot(x - prev.x, y - prev.y);
    out.push({ x, y, p, d: dist });
  };
  for (let i = 0; i < n - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    // 端は延長した仮の点で補う（同じ点を重ねると centripetal の計算が破綻するため）
    const p0 = i > 0 ? points[i - 1] : { x: 2 * p1.x - p2.x, y: 2 * p1.y - p2.y };
    const p3 = i + 2 < n ? points[i + 2] : { x: 2 * p2.x - p1.x, y: 2 * p2.y - p1.y };
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const d01 = Math.max(1e-4, Math.sqrt(Math.hypot(p1.x - p0.x, p1.y - p0.y)));
    const d12 = Math.max(1e-4, Math.sqrt(segLen));
    const d23 = Math.max(1e-4, Math.sqrt(Math.hypot(p3.x - p2.x, p3.y - p2.y)));
    // Hermite 形式の接線（Barry–Goldman を整理したもの）
    const m1x = d12 * ((p1.x - p0.x) / d01 - (p2.x - p0.x) / (d01 + d12) + (p2.x - p1.x) / d12);
    const m1y = d12 * ((p1.y - p0.y) / d01 - (p2.y - p0.y) / (d01 + d12) + (p2.y - p1.y) / d12);
    const m2x = d12 * ((p2.x - p1.x) / d12 - (p3.x - p1.x) / (d12 + d23) + (p3.x - p2.x) / d23);
    const m2y = d12 * ((p2.y - p1.y) / d12 - (p3.y - p1.y) / (d12 + d23) + (p3.y - p2.y) / d23);
    const steps = Math.max(1, Math.ceil(segLen / SAMPLE_STEP));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      push(
        h00 * p1.x + h10 * m1x + h01 * p2.x + h11 * m2x,
        h00 * p1.y + h10 * m1y + h01 * p2.y + h11 * m2y,
        p1.p + (p2.p - p1.p) * t,
      );
    }
  }
  const last = points[n - 1];
  push(last.x, last.y, last.p);

  // 筆圧の細かな揺れで輪郭がでこぼこしないよう、前後のサンプルで平均する
  const m = out.length;
  const pre = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) pre[i + 1] = pre[i] + out[i].p;
  const total = dist;
  return out.map((s, i) => {
    const a = Math.max(0, i - RADIUS_SMOOTH);
    const b = Math.min(m, i + RADIUS_SMOOTH + 1);
    let r = radiusAt(stroke, (pre[b] - pre[a]) / (b - a));
    if (spec.taperStart > 0) r *= taper(s.d / spec.taperStart, spec.taperMin);
    if (complete && spec.taperEnd > 0) r *= taper((total - s.d) / spec.taperEnd, spec.taperMin);
    return { x: s.x, y: s.y, r: Math.max(r, 0.35) };
  });
}

/** 0→1 で min→1 になる緩やかな立ち上がり */
function taper(t: number, min: number): number {
  if (t >= 1) return 1;
  const u = Math.max(0, t);
  return min + (1 - min) * (1 - (1 - u) * (1 - u));
}

/** 輪郭の頂点を間引くしきい値（向きの変化の累計 [rad]・太さの変化・距離） */
const SIMPLIFY_TURN = 0.05;
const SIMPLIFY_RADIUS = 0.06;
const SIMPLIFY_DIST = 10;

/**
 * サンプルを間引く（ほぼまっすぐで太さも変わらない区間の点を省く）。
 * 角や太さの変わり目は必ず残すので、見た目はほとんど変わらない（ずれは 0.1px 未満）。
 */
function simplify(samples: Sample[]): Sample[] {
  // 重なった点を除く
  const pts: Sample[] = [samples[0]];
  for (let i = 1; i < samples.length; i++) {
    const a = pts[pts.length - 1];
    const b = samples[i];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.05) {
      if (b.r > a.r) pts[pts.length - 1] = { x: a.x, y: a.y, r: b.r };
    } else pts.push(b);
  }
  if (pts.length <= 2) return pts;
  const out: Sample[] = [pts[0]];
  let turn = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const kept = out[out.length - 1];
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const a1 = Math.atan2(b.y - a.y, b.x - a.x);
    const a2 = Math.atan2(c.y - b.y, c.x - b.x);
    let d = Math.abs(a2 - a1);
    if (d > Math.PI) d = 2 * Math.PI - d;
    turn += d;
    if (turn > SIMPLIFY_TURN || Math.abs(b.r - kept.r) > SIMPLIFY_RADIUS || Math.hypot(b.x - kept.x, b.y - kept.y) > SIMPLIFY_DIST) {
      out.push(b);
      turn = 0;
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * ストロークの形を塗りつぶし用のパスにする。
 *
 * 中心線の両側に太さぶんずらした輪郭（左側を往路、右側を復路）と、両端の半円で1つの多角形にする。
 * 円と台形を何百個も重ねるより頂点がずっと少なく、描き直しが速い。
 * 急に曲がる所や、太さに比べて曲がりがきつい所では、内側の輪郭が折り返して塗り残しが出るため、
 * そこで多角形を分ける（分けた所は両側の半円が重なってつながる）。
 * どの多角形も同じ向きに回るので、重なっても抜けない（nonzero）。
 */
export function buildStrokePath(stroke: Stroke, points: Point[] = stroke.points, complete = true): Path2D {
  const path = new Path2D();
  if (points.length === 0) return path;
  const circle = (x: number, y: number, r: number) => {
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, Math.PI * 2, true);
  };
  if (points.length === 1) {
    const p = points[0];
    circle(p.x, p.y, radiusAt(stroke, p.p));
    return path;
  }
  const pts = simplify(sampleStroke(stroke, points, complete));
  const n = pts.length;
  if (n === 1) {
    circle(pts[0].x, pts[0].y, pts[0].r);
    return path;
  }

  // 区間ごとの単位方向と長さ
  const dx = new Float64Array(n - 1);
  const dy = new Float64Array(n - 1);
  const len = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const ex = pts[i + 1].x - pts[i].x;
    const ey = pts[i + 1].y - pts[i].y;
    const l = Math.hypot(ex, ey);
    len[i] = l;
    dx[i] = ex / l;
    dy[i] = ey / l;
  }

  // 輪郭が折り返す所（向きの変化 × 太さ が区間の長さに比べて大きい所）で分ける
  const breaks = [0];
  for (let i = 1; i < n - 1; i++) {
    const cos = Math.max(-1, Math.min(1, dx[i - 1] * dx[i] + dy[i - 1] * dy[i]));
    const turn = Math.acos(cos);
    if (turn > 0.6 || turn * pts[i].r > 0.7 * Math.min(len[i - 1], len[i])) breaks.push(i);
  }
  breaks.push(n - 1);

  const lx: number[] = [];
  const ly: number[] = [];
  const rx: number[] = [];
  const ry: number[] = [];
  for (let k = 0; k < breaks.length - 1; k++) {
    const a = breaks[k];
    const b = breaks[k + 1];
    lx.length = ly.length = rx.length = ry.length = 0;
    let nax = 0, nay = 0, nbx = 0, nby = 0;
    for (let i = a; i <= b; i++) {
      // 法線: 端はその区間の向き、途中は前後の区間の向きの平均から
      let tx: number, ty: number;
      if (i === a) {
        tx = dx[i];
        ty = dy[i];
      } else if (i === b) {
        tx = dx[i - 1];
        ty = dy[i - 1];
      } else {
        tx = dx[i - 1] + dx[i];
        ty = dy[i - 1] + dy[i];
        const tl = Math.hypot(tx, ty);
        tx /= tl;
        ty /= tl;
      }
      const nx = -ty;
      const ny = tx;
      if (i === a) {
        nax = nx;
        nay = ny;
      }
      if (i === b) {
        nbx = nx;
        nby = ny;
      }
      const p = pts[i];
      lx.push(p.x + nx * p.r);
      ly.push(p.y + ny * p.r);
      rx.push(p.x - nx * p.r);
      ry.push(p.y - ny * p.r);
    }
    const m = lx.length;
    const pa = pts[a];
    const pb = pts[b];
    path.moveTo(lx[0], ly[0]);
    for (let j = 1; j < m; j++) path.lineTo(lx[j], ly[j]);
    // 終わりの半円（左側 → 先端 → 右側）
    const angB = Math.atan2(nby, nbx);
    path.arc(pb.x, pb.y, pb.r, angB, angB - Math.PI, true);
    for (let j = m - 2; j >= 0; j--) path.lineTo(rx[j], ry[j]);
    // 始まりの半円（右側 → 後端 → 左側）
    const angA = Math.atan2(nay, nax);
    path.arc(pa.x, pa.y, pa.r, angA - Math.PI, angA - 2 * Math.PI, true);
    path.closePath();
  }
  return path;
}

/**
 * ストロークの形を塗りつぶし用のパスにする。
 * 各サンプルの円と、隣り合う円をつなぐ台形を1つのパスに入れて塗る（太さが変わっても継ぎ目が出ない）。
 * 円と台形の回転方向をそろえているので、重なりが抜けることはない（nonzero）。
 */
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

export function isMarker(stroke: Stroke): boolean {
  return stroke.pen === "marker";
}

function fillStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, path: Path2D) {
  if (isMarker(stroke)) {
    // 乗算で重ねる: 下の文字は透け、マーカー同士が重なると少し濃くなる
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = MARKER_VALUES[stroke.color as MarkerColor] ?? MARKER_VALUES.yellow;
    ctx.fill(path, "nonzero");
    ctx.restore();
    return;
  }
  ctx.fillStyle = COLOR_VALUES[stroke.color as PenColor] ?? COLOR_VALUES.black;
  ctx.fill(path, "nonzero");
}

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  if (stroke.points.length === 0) return;
  fillStroke(ctx, stroke, strokePath(stroke));
}

/** 書いている途中のストローク（tip はペン先までの未確定の点。予測点を含む） */
export function drawLiveStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, tip: Point[]) {
  const points = tip.length > 0 ? [...stroke.points, ...tip] : stroke.points;
  if (points.length === 0) return;
  fillStroke(ctx, stroke, buildStrokePath(stroke, points, false));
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

/**
 * 無制限キャンバスの背景（白 + 方眼／ドット）。ctx はページ座標に変換済みであること。
 * scale は表示倍率（縮小時は線が詰まりすぎないよう間引く）
 */
export function drawBackground(ctx: CanvasRenderingContext2D, bg: Background, grid: number, visible: Bounds, scale: number) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(visible.minX, visible.minY, visible.maxX - visible.minX, visible.maxY - visible.minY);
  if (bg === "plain") return;

  let step = grid;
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
