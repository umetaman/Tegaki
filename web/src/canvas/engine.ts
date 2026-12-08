import { strokeHit } from "./hitTest";
import { drawBackground, drawLiveStroke, drawStroke, isMarker, strokeBounds, type Bounds } from "./render";
import {
  type MarkerColor,
  PRESSURE_GAMMA,
  STREAMLINE,
  type Background,
  type PenColor,
  type PenSize,
  type PenType,
  type Point,
  type PressureCurve,
  type Smoothing,
  type Stroke,
  type Tool,
} from "./types";

export interface EngineOptions {
  tool: Tool;
  color: PenColor | MarkerColor;
  size: PenSize;
  penType: PenType;
  pressureCurve: PressureCurve;
  smoothing: Smoothing;
  /** true なら指でも描く（このとき移動・拡大は2本指） */
  fingerDraws: boolean;
  /** 指で小刻みにこすると、その指が消しゴムになる */
  fingerErase: boolean;
  background: Background;
  /** 方眼・ドットの間隔（px） */
  gridSize: number;
  /** 下敷きにする画像（参考画像への書き込み用）。座標 (0,0)〜(width,height) に描く */
  underlay?: { image: CanvasImageSource; width: number; height: number } | null;
  /** true なら書かない（ペン・マウスでも移動だけ） */
  readOnly?: boolean;
  /** true なら、ペン・マウス・指1本のドラッグで変換する範囲（四角）を囲む（2本指は移動） */
  regionMode?: boolean;
  /** 変換する範囲（キャンバス座標）。点線の枠で示し、外側を薄く暗くする */
  region?: Bounds | null;
  /** 範囲を囲み終えた */
  onRegion?: (region: Bounds) => void;
  onStrokeEnd: (stroke: Stroke) => void;
  onErase: (strokeIds: string[]) => void;
  /** 投げ縄で移動・拡大縮小したストローク（id は元と同じ） */
  onTransform: (strokes: Stroke[]) => void;
  onSelectionChange: (count: number) => void;
  onZoomChange: (scale: number) => void;
}

const MIN_SCALE = 0.2;
const MAX_SCALE = 5;
const ERASER_RADIUS = 10; // 画面上の px
/** 指でこすって消すときの消しゴムの半径（画面上の px。指は太いので大きめ） */
const RUB_ERASER_RADIUS = 18;
/** こすり判定: 向きの切り返しをこの回数以上、触れてからこの時間内に検出したら消しゴムにする */
const RUB_REVERSALS = 2;
const RUB_WINDOW = 700; // ms
/** 向きを判定する1区間の長さ（画面上の px） */
const RUB_STEP = 8;
const HANDLE_RADIUS = 9; // 画面上の px（見た目）
const HANDLE_HIT = 26; // 画面上の px（当たり判定）
/** 筆圧のない入力（マウス・指）で筆圧ペンを使うとき、この速さ（画面 px/ms）で最も細くなる */
const SPEED_FOR_THINNEST = 2.2;
/** これより速く（画面上の px/ms）離したら「払い」として終わりを尖らせる */
const FLICK_SPEED = 0.5;
/** 離す直前の速さを測る時間 [ms] */
const FLICK_WINDOW = 50;
const SELECT_COLOR = "#415f91";
const REGION_COLOR = "#007aff";
/** これより小さい（画面上の px）四角は、範囲として扱わない（タップの誤操作） */
const MIN_REGION = 16;

interface View {
  /** 画面左上に対応するキャンバス座標 */
  x: number;
  y: number;
  /** 表示倍率 */
  s: number;
}

interface DrawingState {
  pointerId: number;
  pointerType: string;
  stroke: Stroke;
  streamline: number;
  /** 補正前の最新のペン先（確定前の描画で、補正による遅れを埋めるのに使う） */
  rawTip: Point;
  /** 予測イベントによるペン先の先読み（描画だけに使い、保存しない） */
  predicted: Point[];
  lastTime: number;
  lastScreen: { x: number; y: number };
  simulatedPressure: number;
  /** 直近のペン先の画面上の位置と時刻（離す直前の速さを測るため） */
  trail: { x: number; y: number; t: number }[];
}

/** x' = x * s + tx, y' = y * s + ty */
interface Affine {
  s: number;
  tx: number;
  ty: number;
}

interface Selection {
  ids: Set<string>;
  strokes: Stroke[];
  bounds: Bounds;
  m: Affine;
}

type SelectionDrag =
  | { kind: "move"; pointerId: number; start: { x: number; y: number }; m0: Affine }
  | { kind: "scale"; pointerId: number; anchor: { x: number; y: number }; startDist: number; m0: Affine };

const IDENTITY: Affine = { s: 1, tx: 0, ty: 0 };

let idCounter = 0;
const newId = () => `s${Date.now().toString(36)}${(idCounter++).toString(36)}`;

/**
 * 手書きキャンバス（無制限・拡大縮小可）の描画と入力処理。
 * React の再レンダリングとは切り離し、ネイティブの Pointer Events で直接扱う（遅延を抑えるため）。
 *
 * - base: 背景 + 確定済みストローク（ストロークごとのパスはキャッシュ）
 * - live: 書いている途中のストローク、投げ縄、選択中のストローク（1フレームに1回だけ描き直す）
 */
export class CanvasEngine {
  private readonly baseCtx: CanvasRenderingContext2D;
  private readonly liveCtx: CanvasRenderingContext2D;
  private readonly resizeObserver: ResizeObserver;
  private dpr = 1;
  private viewW = 0;
  private viewH = 0;
  private view: View = { x: -24, y: -84, s: 1 };

  private strokes: Stroke[] = [];
  /** 消しゴムで消している途中（確定前）のストローク */
  private hidden = new Set<string>();
  private lastCommittedId: string | null = null;

  private drawing: DrawingState | null = null;
  private erasing: { pointerId: number; last: { x: number; y: number } | null; radius: number } | null = null;
  /** 指1本で触れている間の「こすり」判定（決まるまでは通常どおりパン・描画する） */
  private rub: {
    pointerId: number;
    start: number;
    view: View;
    path: { x: number; y: number }[];
    anchor: { x: number; y: number };
    dir: { x: number; y: number } | null;
    reversals: number;
  } | null = null;
  private eraserCursor: { x: number; y: number } | null = null;
  private lasso: { pointerId: number; pointerType: string; path: { x: number; y: number }[] } | null = null;
  private selection: Selection | null = null;
  private selDrag: SelectionDrag | null = null;
  /** 範囲を囲んでいる途中（キャンバス座標） */
  private regionDrag: { pointerId: number; pointerType: string; start: { x: number; y: number }; end: { x: number; y: number } } | null =
    null;

  private touches = new Map<number, { x: number; y: number }>();
  private gesture: { cx: number; cy: number; dist: number; view: View } | null = null;
  private penDown = false;
  private pendingSelect: Set<string> | null = null;
  private fitted = false;
  private redrawRequested = false;
  /** 次のフレームで、パン・拡大中の簡易表示ではなく必ず全部描き直す */
  private fullRedrawRequested = false;
  /** 消しゴムで消した所だけ描き直す範囲（キャンバス座標）。全部描き直すときは使わない */
  private dirty: Bounds | null = null;
  private dirtyRequested = false;
  private liveRequested = false;

  /*
   * パン・拡大中の簡易表示: 描き直しが重いページでは、ジェスチャー中は直前の描画結果を画像のまま
   * 動かし・拡大縮小して表示し、指が止まってから全部描き直す（滑らかさを優先）。
   */
  private snapshot: HTMLCanvasElement | null = null;
  private snapshotValid = false;
  /** base に最後に全部描いたときの表示位置 */
  private renderedView: View = { x: 0, y: 0, s: 1 };
  /** 直前の全部描き直しが重かった（簡易表示を使う） */
  private heavy = false;
  private settleTimer = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly base: HTMLCanvasElement,
    private readonly live: HTMLCanvasElement,
    private opts: EngineOptions,
  ) {
    this.baseCtx = base.getContext("2d", { alpha: false })!;
    this.liveCtx = live.getContext("2d", { desynchronized: true })!;

    live.addEventListener("pointerdown", this.onPointerDown);
    live.addEventListener("pointermove", this.onPointerMove);
    live.addEventListener("pointerup", this.onPointerUp);
    live.addEventListener("pointercancel", this.onPointerUp);
    live.addEventListener("wheel", this.onWheel, { passive: false });
    // iOS Safari: スクロール・ズーム・選択・虫眼鏡・長押しメニューを抑止
    live.addEventListener("touchstart", preventDefault, { passive: false });
    live.addEventListener("touchmove", preventDefault, { passive: false });
    live.addEventListener("contextmenu", preventDefault);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  destroy() {
    window.clearTimeout(this.settleTimer);
    const live = this.live;
    live.removeEventListener("pointerdown", this.onPointerDown);
    live.removeEventListener("pointermove", this.onPointerMove);
    live.removeEventListener("pointerup", this.onPointerUp);
    live.removeEventListener("pointercancel", this.onPointerUp);
    live.removeEventListener("wheel", this.onWheel);
    live.removeEventListener("touchstart", preventDefault);
    live.removeEventListener("touchmove", preventDefault);
    live.removeEventListener("contextmenu", preventDefault);
    this.resizeObserver.disconnect();
  }

  setOptions(opts: EngineOptions) {
    const bgChanged = opts.background !== this.opts.background || opts.gridSize !== this.opts.gridSize;
    const toolChanged = opts.tool !== this.opts.tool || opts.readOnly !== this.opts.readOnly;
    const underlayChanged = opts.underlay !== this.opts.underlay;
    const regionChanged = opts.region !== this.opts.region || opts.regionMode !== this.opts.regionMode;
    if (!opts.regionMode) this.regionDrag = null;
    if (opts.regionMode && this.selection) this.setSelection(null);
    this.opts = opts;
    if (regionChanged) this.requestLive();
    if (toolChanged && this.selection) this.clearSelection();
    if (underlayChanged) this.fit();
    else if (bgChanged) this.requestRedraw();
  }

  setStrokes(strokes: Stroke[]) {
    if (strokes === this.strokes) return;
    const prev = this.strokes;
    this.strokes = strokes;
    // 消しゴムで消した（既に base から消してある）ストロークが取り除かれただけなら、描き直さない
    const removedOnlyHidden =
      this.hidden.size > 0 && prev.length - strokes.length === this.hidden.size && strokes.every((s) => !this.hidden.has(s.id));
    this.hidden.clear();
    // 直前に自分で確定したストロークが末尾に追加されただけなら、base には描画済み
    const appendedOnlyMine =
      strokes.length === prev.length + 1 &&
      strokes[strokes.length - 1].id === this.lastCommittedId &&
      (prev.length === 0 || strokes[strokes.length - 2] === prev[prev.length - 1]);
    this.lastCommittedId = null;
    const pending = this.pendingSelect;
    if (pending && strokes.some((s) => pending.has(s.id))) {
      this.pendingSelect = null;
      this.setSelection(strokes.filter((s) => pending.has(s.id)));
      return;
    }
    if (this.selection) this.refreshSelection();
    // 簡易表示中（全部描き直す前）は base が仮の絵なので、描き直す
    if ((!appendedOnlyMine && !removedOnlyHidden) || this.settleTimer) this.requestRedraw();
  }

  /** 選択中のストロークを削除する */
  deleteSelection() {
    const sel = this.selection;
    if (!sel) return;
    this.setSelection(null);
    this.opts.onErase([...sel.ids]);
  }

  clearSelection() {
    this.setSelection(null);
  }

  /** 選択中のストローク（移動・拡大縮小を反映したもの）。選択がなければ空 */
  getSelection(): Stroke[] {
    const sel = this.selection;
    if (!sel) return [];
    const { s, tx, ty } = sel.m;
    return s === 1 && tx === 0 && ty === 0 ? sel.strokes : sel.strokes.map((st) => transformStroke(st, sel.m));
  }

  /** 画面の中心のキャンバス座標（貼り付け位置に使う） */
  viewCenter() {
    return this.toCanvas(this.viewW / 2, this.viewH / 2);
  }

  /** 次に setStrokes でこれらの id が届いたら選択する（貼り付けた直後に動かせるように） */
  selectWhenAdded(ids: string[]) {
    this.pendingSelect = new Set(ids);
  }

  /** 表示倍率を 100% に戻す（画面中央を基準に） */
  resetZoom() {
    if (this.opts.underlay) this.fit();
    else this.zoomAt(1, this.viewW / 2, this.viewH / 2);
  }

  /** 下敷き画像の全体が収まるように表示する（下敷きがなければ何もしない） */
  fit() {
    const u = this.opts.underlay;
    if (!u || this.viewW === 0 || this.viewH === 0) {
      this.requestRedraw();
      return;
    }
    const s = this.fitScale();
    this.view = { x: u.width / 2 - this.viewW / 2 / s, y: u.height / 2 - this.viewH / 2 / s, s };
    this.fitted = true;
    this.opts.onZoomChange(s);
    this.requestRedraw();
  }

  private fitScale() {
    const u = this.opts.underlay;
    if (!u) return 1;
    return Math.min(MAX_SCALE, Math.min(this.viewW / u.width, this.viewH / u.height) * 0.96);
  }

  /** 最小倍率（大きな下敷き画像は全体表示よりさらに縮小できるようにする） */
  private minScale() {
    return this.opts.underlay ? Math.min(MIN_SCALE, this.fitScale() * 0.5) : MIN_SCALE;
  }

  // ---------------------------------------------------------------- 座標

  private toCanvas(sx: number, sy: number) {
    return { x: sx / this.view.s + this.view.x, y: sy / this.view.s + this.view.y };
  }

  private screenPos(e: { clientX: number; clientY: number }) {
    const rect = this.live.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private canvasPos(e: { clientX: number; clientY: number }) {
    const p = this.screenPos(e);
    return this.toCanvas(p.x, p.y);
  }

  private zoomAt(scale: number, sx: number, sy: number) {
    const s = clamp(scale, this.minScale(), MAX_SCALE);
    const anchor = this.toCanvas(sx, sy);
    const prevS = this.view.s;
    this.view = { x: anchor.x - sx / s, y: anchor.y - sy / s, s };
    if (Math.round(prevS * 100) !== Math.round(s * 100)) this.opts.onZoomChange(s);
    this.requestRedraw(true);
  }

  // ---------------------------------------------------------------- 表示

  private resize() {
    const rect = this.container.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.viewW = rect.width;
    this.viewH = rect.height;
    for (const c of [this.base, this.live]) {
      c.width = Math.round(rect.width * this.dpr);
      c.height = Math.round(rect.height * this.dpr);
      c.style.width = `${rect.width}px`;
      c.style.height = `${rect.height}px`;
    }
    if (this.opts.underlay && !this.fitted) this.fit();
    this.redraw();
  }

  private applyViewTransform(ctx: CanvasRenderingContext2D) {
    const k = this.dpr * this.view.s;
    ctx.setTransform(k, 0, 0, k, -this.view.x * k, -this.view.y * k);
  }

  private visibleBounds(): Bounds {
    const { x, y, s } = this.view;
    return { minX: x, minY: y, maxX: x + this.viewW / s, maxY: y + this.viewH / s };
  }

  /** interactive: パン・拡大による描き直し（重いページでは簡易表示にする） */
  private requestRedraw(interactive = false) {
    if (!interactive) this.fullRedrawRequested = true;
    if (this.redrawRequested) return;
    this.redrawRequested = true;
    requestAnimationFrame(() => {
      this.redrawRequested = false;
      const full = this.fullRedrawRequested;
      this.fullRedrawRequested = false;
      this.dirty = null;
      if (!full && this.heavy) this.quickRedraw();
      else this.redraw();
    });
  }

  /** 範囲 r だけ描き直す（消しゴム用。全部描き直すより速い） */
  private requestPartialRedraw(r: Bounds) {
    if (this.redrawRequested || this.settleTimer) {
      this.requestRedraw();
      return;
    }
    const d = this.dirty;
    this.dirty = d
      ? { minX: Math.min(d.minX, r.minX), minY: Math.min(d.minY, r.minY), maxX: Math.max(d.maxX, r.maxX), maxY: Math.max(d.maxY, r.maxY) }
      : r;
    if (this.dirtyRequested) return;
    this.dirtyRequested = true;
    requestAnimationFrame(() => {
      this.dirtyRequested = false;
      const area = this.dirty;
      this.dirty = null;
      if (area && !this.redrawRequested) this.redrawArea(area);
    });
  }
  private redrawArea(area: Bounds) {
    const ctx = this.baseCtx;
    this.applyViewTransform(ctx);
    // 切り抜きの境目がにじまない（半端な画素で古い絵と混ざらない）よう、画面の画素の境目にそろえる
    const k = this.dpr * this.view.s;
    const { x: vx, y: vy } = this.view;
    const r = {
      minX: Math.floor((area.minX - vx) * k - 1) / k + vx,
      minY: Math.floor((area.minY - vy) * k - 1) / k + vy,
      maxX: Math.ceil((area.maxX - vx) * k + 1) / k + vx,
      maxY: Math.ceil((area.maxY - vy) * k + 1) / k + vy,
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY);
    ctx.clip();
    this.drawBackdrop(ctx, r);
    const selected = this.selection?.ids;
    for (const s of this.strokes) {
      if (this.hidden.has(s.id) || selected?.has(s.id)) continue;
      const b = strokeBounds(s);
      if (b.maxX < r.minX || b.minX > r.maxX || b.maxY < r.minY || b.minY > r.maxY) continue;
      drawStroke(ctx, s);
    }
    ctx.restore();
    this.snapshotValid = false;
  }

  /** 直前の描画結果を、今の表示位置に合わせて動かし・拡大縮小して描く。止まってから全部描き直す */
  private quickRedraw() {
    const ctx = this.baseCtx;
    if (!this.snapshotValid) {
      const snap = (this.snapshot ??= document.createElement("canvas"));
      if (snap.width !== this.base.width || snap.height !== this.base.height) {
        snap.width = this.base.width;
        snap.height = this.base.height;
      }
      const sctx = snap.getContext("2d")!;
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, snap.width, snap.height);
      sctx.drawImage(this.base, 0, 0);
      this.snapshotValid = true;
    }
    // 画像の外側（パンで見えてきた所）は背景だけ先に描く
    this.applyViewTransform(ctx);
    this.drawBackdrop(ctx, this.visibleBounds());
    const r = this.renderedView;
    const { x, y, s } = this.view;
    const k = s / r.s;
    ctx.setTransform(k, 0, 0, k, (r.x - x) * this.dpr * s, (r.y - y) * this.dpr * s);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.snapshot!, 0, 0);
    this.renderLive();
    window.clearTimeout(this.settleTimer);
    this.settleTimer = window.setTimeout(() => this.redraw(), 160);
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, visible: Bounds) {
    const u = this.opts.underlay;
    if (u) {
      ctx.fillStyle = "#e6e8ec";
      ctx.fillRect(visible.minX, visible.minY, visible.maxX - visible.minX, visible.maxY - visible.minY);
      ctx.drawImage(u.image, 0, 0, u.width, u.height);
    } else {
      drawBackground(ctx, this.opts.background, this.opts.gridSize, visible, this.view.s);
    }
  }

  private requestLive() {
    if (this.liveRequested) return;
    this.liveRequested = true;
    requestAnimationFrame(() => {
      this.liveRequested = false;
      this.renderLive();
    });
  }

  private redraw() {
    window.clearTimeout(this.settleTimer);
    this.settleTimer = 0;
    const t0 = performance.now();
    const ctx = this.baseCtx;
    this.applyViewTransform(ctx);
    const visible = this.visibleBounds();
    this.drawBackdrop(ctx, visible);
    const selected = this.selection?.ids;
    let points = 0;
    for (const s of this.strokes) {
      if (this.hidden.has(s.id) || selected?.has(s.id)) continue;
      const b = strokeBounds(s);
      if (b.maxX < visible.minX || b.minX > visible.maxX || b.maxY < visible.minY || b.minY > visible.maxY) {
        continue;
      }
      drawStroke(ctx, s);
      points += s.points.length;
    }
    this.renderedView = { ...this.view };
    this.snapshotValid = false;
    // 時間は GPU の処理を含まないことがあるので、描いた点の数でも判断する
    this.heavy = performance.now() - t0 > 8 || points > 20000;
    // パン・拡大中も書きかけの線や選択は live 側で描き直す
    this.renderLive();
  }

  private clearLive() {
    const ctx = this.liveCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.live.width, this.live.height);
  }

  private renderLive() {
    this.clearLive();
    const ctx = this.liveCtx;
    this.applyViewTransform(ctx);
    const px = 1 / this.view.s; // 画面上の 1px
    // live 層は透明なので、マーカーを乗算で見せるには層ごと乗算で重ねる（そのときだけ）
    const multiply = (this.drawing && isMarker(this.drawing.stroke)) || this.selection?.strokes.some(isMarker);
    const blend = multiply ? "multiply" : "";
    if (this.live.style.mixBlendMode !== blend) this.live.style.mixBlendMode = blend;

    if (this.selection) this.renderSelection(ctx, px);
    this.renderRegion(ctx, px);

    if (this.drawing) {
      const d = this.drawing;
      drawLiveStroke(ctx, d.stroke, [d.rawTip, ...d.predicted]);
    } else if (this.lasso && this.lasso.path.length > 1) {
      const path = this.lasso.path;
      ctx.beginPath();
      ctx.moveTo(path[0].x, path[0].y);
      for (const p of path) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fillStyle = "rgba(65, 95, 145, 0.08)";
      ctx.fill();
      ctx.setLineDash([6 * px, 5 * px]);
      ctx.lineWidth = 1.5 * px;
      ctx.strokeStyle = SELECT_COLOR;
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (this.eraserCursor) {
      const pt = this.eraserCursor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, (this.erasing?.radius ?? ERASER_RADIUS) * px, 0, Math.PI * 2);
      ctx.lineWidth = 1.5 * px;
      ctx.strokeStyle = "rgba(60,60,60,0.6)";
      ctx.stroke();
    }
  }

  /** 変換する範囲: 外側を薄く暗くして、点線の枠を描く */
  private renderRegion(ctx: CanvasRenderingContext2D, px: number) {
    const d = this.regionDrag;
    const r = d ? rectOf(d.start, d.end) : this.opts.region;
    if (!r && !this.opts.regionMode) return;
    const v = this.visibleBounds();
    ctx.beginPath();
    ctx.rect(v.minX, v.minY, v.maxX - v.minX, v.maxY - v.minY);
    if (r) ctx.rect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY);
    ctx.fillStyle = "rgba(0, 0, 0, 0.12)";
    ctx.fill("evenodd");
    if (!r) return;
    ctx.setLineDash([8 * px, 6 * px]);
    ctx.lineWidth = 2 * px;
    ctx.strokeStyle = REGION_COLOR;
    ctx.strokeRect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY);
    ctx.setLineDash([]);
  }

  private renderSelection(ctx: CanvasRenderingContext2D, px: number) {
    const sel = this.selection!;
    const { s, tx, ty } = sel.m;
    ctx.save();
    ctx.transform(s, 0, 0, s, tx, ty);
    for (const st of sel.strokes) drawStroke(ctx, st);
    ctx.restore();

    const r = this.selectionRect();
    const pad = 6 * px;
    ctx.setLineDash([6 * px, 4 * px]);
    ctx.lineWidth = 1.5 * px;
    ctx.strokeStyle = SELECT_COLOR;
    ctx.strokeRect(r.minX - pad, r.minY - pad, r.maxX - r.minX + pad * 2, r.maxY - r.minY + pad * 2);
    ctx.setLineDash([]);
    for (const h of this.handles()) {
      ctx.beginPath();
      ctx.arc(h.x, h.y, HANDLE_RADIUS * px, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = 2.5 * px;
      ctx.strokeStyle = SELECT_COLOR;
      ctx.stroke();
    }
  }

  // ---------------------------------------------------------------- 入力（振り分け）

  /** ペン・マウスの筆圧に感度カーブを掛ける */
  private penPressure(e: PointerEvent): number {
    const raw = e.pressure > 0 ? e.pressure : 0.05;
    return Math.pow(Math.min(1, raw), PRESSURE_GAMMA[this.opts.pressureCurve]);
  }

  private busy() {
    return Boolean(this.drawing || this.erasing || this.lasso || this.selDrag || this.regionDrag);
  }

  private onPointerDown = (e: PointerEvent) => {
    e.preventDefault();

    if (e.pointerType === "touch") {
      if (this.penDown) return; // ペンで書いている間の手のひらは無視
      this.touches.set(e.pointerId, this.screenPos(e));
      this.capture(e.pointerId);
      const single = this.touches.size === 1 && !this.busy();
      if (this.opts.regionMode && !this.opts.readOnly) {
        // 範囲を囲むときは指1本で囲み、2本目が来たら移動・拡大に切り替える
        this.rub = null;
        if (single) {
          this.startRegion(e);
          return;
        }
        this.cancelTouchInput();
        this.beginGestureIfAllowed();
        return;
      }
      this.rub =
        single && this.opts.fingerErase && !this.opts.readOnly
          ? {
              pointerId: e.pointerId,
              start: e.timeStamp,
              view: { ...this.view },
              path: [this.screenPos(e)],
              anchor: this.screenPos(e),
              dir: null,
              reversals: 0,
            }
          : null;
      if (this.opts.fingerDraws && !this.opts.readOnly && single) {
        this.startInput(e, this.opts.tool);
        return;
      }
      // 2本目の指が来たら、指で始めた操作は取り消してパン・ズームに切り替える
      this.cancelTouchInput();
      this.beginGestureIfAllowed();
      return;
    }

    if (e.pointerType === "mouse" && e.button !== 0) return;
    // ペン（またはマウス）優先: 指の操作はすべて中断
    this.cancelTouchInput();
    this.touches.clear();
    this.gesture = null;
    if (this.busy()) return;

    if (this.opts.readOnly) {
      // 見るだけのときは、ペン・マウスのドラッグで移動する
      this.touches.set(e.pointerId, this.screenPos(e));
      this.capture(e.pointerId);
      this.beginGesture();
      return;
    }
    if (e.pointerType === "pen") this.penDown = true;
    this.capture(e.pointerId);
    if (this.opts.regionMode) {
      this.startRegion(e);
      return;
    }
    // ペンのサイドボタン／消しゴム端（buttons & 32）は消しゴムとして扱う
    const tool: Tool = e.buttons & 32 ? "eraser" : this.opts.tool;
    this.startInput(e, tool);
  };

  /**
   * 指のこすり判定。小刻みに向きを切り返したら、その指を消しゴムにする（true を返したらこのイベントは処理済み）。
   * パンしていた分は元に戻し、触れてからなぞった所もまとめて消す。
   */
  private trackRub(e: PointerEvent): boolean {
    const r = this.rub!;
    if (this.touches.size !== 1 || e.timeStamp - r.start > RUB_WINDOW) {
      this.rub = null;
      return false;
    }
    for (const ce of coalesced(e)) {
      const p = this.screenPos(ce);
      r.path.push(p);
      const dx = p.x - r.anchor.x;
      const dy = p.y - r.anchor.y;
      const len = Math.hypot(dx, dy);
      if (len < RUB_STEP) continue;
      const dir = { x: dx / len, y: dy / len };
      if (r.dir && dir.x * r.dir.x + dir.y * r.dir.y < -0.5) r.reversals++;
      r.dir = dir;
      r.anchor = p;
    }
    if (r.reversals < RUB_REVERSALS) return false;

    // 消しゴムに切り替える
    this.rub = null;
    if (this.drawing?.pointerId === e.pointerId) {
      this.drawing = null;
    }
    // 指は touches に残す（2本目の指が来たら消しゴムを確定してピンチに切り替える）
    this.gesture = null;
    this.view = r.view;
    this.requestRedraw();
    if (this.selection) this.setSelection(null);
    this.erasing = { pointerId: e.pointerId, last: null, radius: RUB_ERASER_RADIUS };
    for (const p of r.path) this.eraseAt(this.toCanvas(p.x, p.y));
    return true;
  }

  private startInput(e: PointerEvent, tool: Tool) {
    if (tool === "lasso") {
      this.startLassoOrDrag(e);
      return;
    }
    if (this.selection) this.setSelection(null);
    if (tool === "eraser") {
      this.erasing = { pointerId: e.pointerId, last: null, radius: ERASER_RADIUS };
      this.eraseAt(this.canvasPos(e));
      return;
    }
    this.startStroke(e);
  }

  private onPointerMove = (e: PointerEvent) => {
    const id = e.pointerId;
    if (this.rub?.pointerId === id && this.trackRub(e)) return;
    if (this.drawing?.pointerId === id) return this.extendStroke(e);
    if (this.erasing?.pointerId === id) {
      for (const ce of coalesced(e)) this.eraseAt(this.canvasPos(ce));
      return;
    }
    if (this.lasso?.pointerId === id) return this.extendLasso(e);
    if (this.selDrag?.pointerId === id) return this.updateSelectionDrag(e);
    if (this.regionDrag?.pointerId === id) {
      this.regionDrag.end = this.canvasPos(e);
      this.requestLive();
      return;
    }
    if (this.touches.has(id)) {
      this.touches.set(id, this.screenPos(e));
      this.updateGesture();
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const id = e.pointerId;
    if (e.pointerType === "pen") this.penDown = false;

    if (this.rub?.pointerId === id) this.rub = null;
    if (this.drawing?.pointerId === id) this.commitDrawing(e);
    else if (this.erasing?.pointerId === id) this.finishErasing();
    else if (this.lasso?.pointerId === id) this.finishLasso();
    else if (this.selDrag?.pointerId === id) this.finishSelectionDrag();
    else if (this.regionDrag?.pointerId === id) this.finishRegion(e);

    if (this.touches.delete(id)) {
      if (!this.busy()) this.beginGestureIfAllowed();
      else this.gesture = null;
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      // トラックパッドのピンチ、または Ctrl + ホイール
      const p = this.screenPos(e);
      this.zoomAt(this.view.s * Math.exp(-e.deltaY * 0.01), p.x, p.y);
      return;
    }
    const s = this.view.s;
    this.view.x += (e.shiftKey ? e.deltaY : e.deltaX) / s;
    this.view.y += (e.shiftKey ? 0 : e.deltaY) / s;
    this.requestRedraw(true);
  };

  private capture(pointerId: number) {
    try {
      this.live.setPointerCapture(pointerId);
    } catch {
      // ポインターが既に離れている場合などは無視
    }
  }

  /** 指で始めた描画・消しゴム・投げ縄を取り消す */
  private cancelTouchInput() {
    if (this.drawing?.pointerType === "touch") {
      this.drawing = null;
      this.requestLive();
    }
    if (this.erasing && this.touches.has(this.erasing.pointerId)) this.finishErasing();
    if (this.lasso?.pointerType === "touch") {
      this.lasso = null;
      this.requestLive();
    }
    if (this.regionDrag?.pointerType === "touch") {
      this.regionDrag = null;
      this.requestLive();
    }
    if (this.selDrag && this.touches.has(this.selDrag.pointerId)) {
      if (this.selection) this.selection.m = this.selDrag.m0;
      this.selDrag = null;
      this.requestLive();
    }
  }

  // ---------------------------------------------------------------- パン・ピンチズーム

  private touchCenter() {
    const pts = [...this.touches.values()];
    const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const dist = pts.length >= 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    return { cx, cy, dist };
  }

  /**
   * キャンバスの移動は2本指だけ（1本指では動かさない。手のひらや指が触れても画面がずれないように）。
   * 見るだけのとき（参考画像）は1本指・ペン・マウスでも動かす。
   */
  private beginGestureIfAllowed() {
    if (this.touches.size >= 2 || (this.opts.readOnly && this.touches.size === 1)) this.beginGesture();
    else this.gesture = null;
  }

  /** 指の本数が変わるたびに基準を取り直す（ジャンプしないように） */
  private beginGesture() {
    if (this.touches.size === 0) {
      this.gesture = null;
      return;
    }
    const c = this.touchCenter();
    this.gesture = { ...c, view: { ...this.view } };
  }

  private updateGesture() {
    const g = this.gesture;
    if (!g) return;
    const c = this.touchCenter();
    const s = g.dist > 0 && c.dist > 0 ? clamp((g.view.s * c.dist) / g.dist, this.minScale(), MAX_SCALE) : g.view.s;
    // ジェスチャー開始時に指の中心にあった点が、今の指の中心に来るようにする
    const ax = g.cx / g.view.s + g.view.x;
    const ay = g.cy / g.view.s + g.view.y;
    const prevS = this.view.s;
    this.view = { x: ax - c.cx / s, y: ay - c.cy / s, s };
    if (Math.round(prevS * 100) !== Math.round(s * 100)) this.opts.onZoomChange(s);
    this.requestRedraw(true);
  }

  // ---------------------------------------------------------------- ペン

  private startStroke(e: PointerEvent) {
    const pos = this.canvasPos(e);
    const isPen = e.pointerType === "pen";
    const startPressure = isPen ? this.penPressure(e) : this.opts.penType === "pressure" ? 0.6 : 0.5;
    const pt: Point = { ...pos, p: startPressure };
    const stroke: Stroke = {
      id: newId(),
      points: [pt],
      color: this.opts.color,
      size: this.opts.size,
      pen: this.opts.penType,
    };
    // 拡大中に書いた線も、画面上で同じ太さに見えるようにする
    if (Math.abs(this.view.s - 1) > 0.01) stroke.w = 1 / this.view.s;
    this.drawing = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      stroke,
      streamline: STREAMLINE[this.opts.smoothing],
      rawTip: pt,
      predicted: [],
      lastTime: e.timeStamp,
      lastScreen: this.screenPos(e),
      simulatedPressure: startPressure,
      trail: [{ ...this.screenPos(e), t: e.timeStamp }],
    };
    this.renderLive(); // タップした瞬間に点を表示
  }

  /** 1つの入力点の筆圧を決める（ペンは実際の筆圧、それ以外は筆圧ペンのときだけ速さから推定） */
  private pressureFor(d: DrawingState, e: PointerEvent): number {
    if (e.pointerType === "pen") {
      // ペンの筆圧は細かく揺れるので軽くならす（太さのでこぼこを防ぐ）
      d.simulatedPressure += (this.penPressure(e) - d.simulatedPressure) * 0.45;
      return d.simulatedPressure;
    }
    if (d.stroke.pen !== "pressure") return 0.5;
    const sp = this.screenPos(e);
    const dt = Math.max(1, e.timeStamp - d.lastTime);
    const speed = Math.hypot(sp.x - d.lastScreen.x, sp.y - d.lastScreen.y) / dt;
    d.lastScreen = sp;
    const target = clamp(1 - speed / SPEED_FOR_THINNEST, 0.15, 1);
    d.simulatedPressure += (target - d.simulatedPressure) * 0.25;
    return d.simulatedPressure;
  }

  private extendStroke(e: PointerEvent) {
    const d = this.drawing!;
    const pts = d.stroke.points;
    const minDist = 0.6 / this.view.s;
    for (const ce of coalesced(e)) {
      const pos = this.canvasPos(ce);
      const p = this.pressureFor(d, ce);
      d.lastTime = ce.timeStamp;
      d.rawTip = { ...pos, p };
      d.trail.push({ ...this.screenPos(ce), t: ce.timeStamp });
      // 手ぶれ補正: 新しい点を直前の点に少し寄せる
      const last = pts[pts.length - 1];
      const k = 1 - d.streamline;
      const sm: Point = { x: last.x + (pos.x - last.x) * k, y: last.y + (pos.y - last.y) * k, p };
      if (Math.hypot(sm.x - last.x, sm.y - last.y) < minDist) {
        last.p = Math.max(last.p, p); // 止めて押し込んだときの筆圧は反映する
        continue;
      }
      pts.push(sm);
    }
    while (d.trail.length > 2 && d.trail[0].t < d.lastTime - FLICK_WINDOW * 2) d.trail.shift();
    // ペン先の先読み（対応ブラウザのみ）で、描画の遅れを小さく見せる
    const predicted = e.getPredictedEvents?.() ?? [];
    d.predicted = predicted.slice(0, 2).map((pe) => ({ ...this.canvasPos(pe), p: d.rawTip.p }));
    this.requestLive();
  }

  /** 離す直前（FLICK_WINDOW ms）のペン先の速さ（画面上の px/ms） */
  private flickSpeed(d: DrawingState): number {
    const tr = d.trail;
    const end = tr[tr.length - 1];
    let len = 0;
    let i = tr.length - 1;
    for (; i > 0 && end.t - tr[i - 1].t <= FLICK_WINDOW; i--) len += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].y - tr[i - 1].y);
    const dt = end.t - tr[i].t;
    return dt > 4 ? len / dt : 0;
  }

  private commitDrawing(up?: PointerEvent) {
    const d = this.drawing!;
    this.drawing = null;
    const stroke = d.stroke;
    // ペンを離したイベントの位置まで線を届かせる（離す瞬間の筆圧は 0 なので筆圧は直前の値を使う）
    if (up && up.type === "pointerup") {
      for (const ce of coalesced(up)) d.rawTip = { ...this.canvasPos(ce), p: d.rawTip.p };
    }
    const pts = stroke.points;
    const flick = d.pointerType === "pen" && stroke.pen === "pressure" && pts.length > 2 ? this.flickSpeed(d) : 0;
    if (flick > FLICK_SPEED) {
      // 払い: 速く離したときは、末尾に向かって筆圧を落として先を尖らせる（速いほど長く）
      const last = pts[pts.length - 1];
      if (Math.hypot(d.rawTip.x - last.x, d.rawTip.y - last.y) > 0.5 / this.view.s) pts.push(d.rawTip);
      const taperLen = clamp(flick * 22, 10, 40) / this.view.s;
      let dist = 0;
      for (let i = pts.length - 1; i > 0 && dist < taperLen; i--) {
        const k = Math.pow(dist / taperLen, 0.7);
        pts[i] = { ...pts[i], p: pts[i].p * k };
        dist += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      }
      d.rawTip = pts[pts.length - 1];
    } else if (d.pointerType === "pen" && pts.length > 2) {
      // Apple Pencil は離す直前に筆圧が急に抜けるため、末尾が細く消えて「伸びきらない」ように見える。
      // 止めて離したときは、末尾の数 px だけ直前の筆圧の 8 割より細くならないようにする
      let peak = 0;
      for (let i = Math.max(0, pts.length - 40); i < pts.length; i++) peak = Math.max(peak, pts[i].p);
      const floor = peak * 0.8;
      const tail = 10 / this.view.s;
      let len = 0;
      for (let i = pts.length - 1; i > 0 && len < tail; i--) {
        if (pts[i].p < floor) pts[i].p = floor;
        len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      }
      if (d.rawTip.p < floor) d.rawTip = { ...d.rawTip, p: floor };
    }
    // 補正で遅れていた分、最後はペンを離した位置まで線を届かせる
    const last = stroke.points[stroke.points.length - 1];
    if (Math.hypot(d.rawTip.x - last.x, d.rawTip.y - last.y) > 0.5 / this.view.s) stroke.points.push(d.rawTip);

    const ctx = this.baseCtx;
    this.applyViewTransform(ctx);
    drawStroke(ctx, stroke);
    this.renderLive();
    this.lastCommittedId = stroke.id;
    this.opts.onStrokeEnd(stroke);
  }

  // ---------------------------------------------------------------- 消しゴム

  private eraseAt(pt: { x: number; y: number }) {
    const er = this.erasing!;
    const radius = er.radius / this.view.s;
    // 速く動かしたときに取りこぼさないよう、前回位置から補間して判定する
    const from = er.last ?? pt;
    const dist = Math.hypot(pt.x - from.x, pt.y - from.y);
    const steps = Math.max(1, Math.ceil(dist / (radius / 2)));
    let changed: Bounds | null = null;
    for (let i = 1; i <= steps; i++) {
      const x = from.x + ((pt.x - from.x) * i) / steps;
      const y = from.y + ((pt.y - from.y) * i) / steps;
      for (const s of this.strokes) {
        if (this.hidden.has(s.id)) continue;
        if (strokeHit(s, x, y, radius)) {
          this.hidden.add(s.id);
          const b = strokeBounds(s);
          changed = changed
            ? { minX: Math.min(changed.minX, b.minX), minY: Math.min(changed.minY, b.minY), maxX: Math.max(changed.maxX, b.maxX), maxY: Math.max(changed.maxY, b.maxY) }
            : b;
        }
      }
    }
    er.last = pt;
    if (changed) this.requestPartialRedraw(changed);
    this.eraserCursor = pt;
    this.requestLive();
  }

  private finishErasing() {
    this.erasing = null;
    this.eraserCursor = null;
    this.requestLive();
    if (this.hidden.size > 0) {
      // 1回のなぞりで消したストロークを1つの操作として確定（Undo の単位）
      this.opts.onErase([...this.hidden]);
    }
  }

  // ---------------------------------------------------------------- 投げ縄選択

  private startLassoOrDrag(e: PointerEvent) {
    const pos = this.canvasPos(e);
    if (this.selection) {
      const hitR = HANDLE_HIT / this.view.s;
      const hs = this.handles();
      for (let i = 0; i < hs.length; i++) {
        if (Math.hypot(pos.x - hs[i].x, pos.y - hs[i].y) <= hitR) {
          const anchor = hs[(i + 2) % 4]; // 対角の角を基準に拡大縮小
          this.selDrag = {
            kind: "scale",
            pointerId: e.pointerId,
            anchor,
            startDist: Math.max(1e-3, Math.hypot(pos.x - anchor.x, pos.y - anchor.y)),
            m0: { ...this.selection.m },
          };
          return;
        }
      }
      const r = this.selectionRect();
      const pad = HANDLE_HIT / this.view.s / 2;
      if (pos.x >= r.minX - pad && pos.x <= r.maxX + pad && pos.y >= r.minY - pad && pos.y <= r.maxY + pad) {
        this.selDrag = { kind: "move", pointerId: e.pointerId, start: pos, m0: { ...this.selection.m } };
        return;
      }
      this.setSelection(null);
    }
    this.lasso = { pointerId: e.pointerId, pointerType: e.pointerType, path: [pos] };
  }

  private extendLasso(e: PointerEvent) {
    const path = this.lasso!.path;
    for (const ce of coalesced(e)) {
      const pos = this.canvasPos(ce);
      const last = path[path.length - 1];
      if (Math.hypot(pos.x - last.x, pos.y - last.y) * this.view.s >= 2) path.push(pos);
    }
    this.requestLive();
  }

  private finishLasso() {
    const path = this.lasso!.path;
    this.lasso = null;
    if (path.length < 3) {
      this.requestLive();
      return;
    }
    const pb = polygonBounds(path);
    // 点の半分以上が投げ縄の内側にあるストロークを選ぶ
    const picked = this.strokes.filter((s) => {
      const b = strokeBounds(s);
      if (b.maxX < pb.minX || b.minX > pb.maxX || b.maxY < pb.minY || b.minY > pb.maxY) return false;
      let inside = 0;
      for (const p of s.points) if (pointInPolygon(p.x, p.y, path)) inside++;
      return inside * 2 >= s.points.length;
    });
    this.setSelection(picked.length > 0 ? picked : null);
  }

  // ---------------------------------------------------------------- 変換する範囲

  private startRegion(e: PointerEvent) {
    const pos = this.canvasPos(e);
    this.regionDrag = { pointerId: e.pointerId, pointerType: e.pointerType, start: pos, end: pos };
    this.requestLive();
  }

  private finishRegion(e: PointerEvent) {
    const d = this.regionDrag!;
    d.end = this.canvasPos(e);
    this.regionDrag = null;
    const r = rectOf(d.start, d.end);
    const s = this.view.s;
    if ((r.maxX - r.minX) * s >= MIN_REGION && (r.maxY - r.minY) * s >= MIN_REGION) this.opts.onRegion?.(r);
    this.requestLive();
  }

  private updateSelectionDrag(e: PointerEvent) {
    const sel = this.selection;
    const g = this.selDrag!;
    if (!sel) return;
    const pos = this.canvasPos(e);
    if (g.kind === "move") {
      sel.m = { s: g.m0.s, tx: g.m0.tx + pos.x - g.start.x, ty: g.m0.ty + pos.y - g.start.y };
    } else {
      const dist = Math.hypot(pos.x - g.anchor.x, pos.y - g.anchor.y);
      const k = clamp(dist / g.startDist, 0.05 / g.m0.s, 20 / g.m0.s);
      sel.m = {
        s: g.m0.s * k,
        tx: g.anchor.x + (g.m0.tx - g.anchor.x) * k,
        ty: g.anchor.y + (g.m0.ty - g.anchor.y) * k,
      };
    }
    this.requestLive();
  }

  private finishSelectionDrag() {
    const sel = this.selection;
    this.selDrag = null;
    if (!sel) return;
    const { s, tx, ty } = sel.m;
    if (s === 1 && Math.abs(tx) < 0.01 && Math.abs(ty) < 0.01) return;
    const moved = sel.strokes.map((st) => transformStroke(st, sel.m));
    sel.strokes = moved;
    sel.bounds = unionBounds(moved);
    sel.m = { ...IDENTITY };
    this.requestLive();
    this.opts.onTransform(moved);
  }

  private setSelection(strokes: Stroke[] | null) {
    const prevCount = this.selection?.ids.size ?? 0;
    this.selection =
      strokes && strokes.length > 0
        ? { ids: new Set(strokes.map((s) => s.id)), strokes, bounds: unionBounds(strokes), m: { ...IDENTITY } }
        : null;
    this.selDrag = null;
    const count = this.selection?.ids.size ?? 0;
    if (count !== prevCount) this.opts.onSelectionChange(count);
    this.requestRedraw();
  }

  /** Undo などでストロークが入れ替わったときに、選択中のストロークを最新にそろえる */
  private refreshSelection() {
    const sel = this.selection!;
    const current = this.strokes.filter((s) => sel.ids.has(s.id));
    if (current.length === 0) {
      this.setSelection(null);
      return;
    }
    sel.strokes = current;
    sel.ids = new Set(current.map((s) => s.id));
    sel.bounds = unionBounds(current);
    if (!this.selDrag) sel.m = { ...IDENTITY };
  }

  private selectionRect(): Bounds {
    const { bounds: b, m } = this.selection!;
    return { minX: b.minX * m.s + m.tx, minY: b.minY * m.s + m.ty, maxX: b.maxX * m.s + m.tx, maxY: b.maxY * m.s + m.ty };
  }

  /** 選択枠の四隅（左上・右上・右下・左下） */
  private handles() {
    const r = this.selectionRect();
    const pad = 6 / this.view.s;
    return [
      { x: r.minX - pad, y: r.minY - pad },
      { x: r.maxX + pad, y: r.minY - pad },
      { x: r.maxX + pad, y: r.maxY + pad },
      { x: r.minX - pad, y: r.maxY + pad },
    ];
  }
}

function transformStroke(st: Stroke, m: Affine): Stroke {
  return {
    ...st,
    points: st.points.map((p) => ({ x: p.x * m.s + m.tx, y: p.y * m.s + m.ty, p: p.p })),
    w: (st.w ?? 1) * m.s,
  };
}

function unionBounds(strokes: Stroke[]): Bounds {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const s of strokes) {
    const sb = strokeBounds(s);
    b.minX = Math.min(b.minX, sb.minX);
    b.minY = Math.min(b.minY, sb.minY);
    b.maxX = Math.max(b.maxX, sb.maxX);
    b.maxY = Math.max(b.maxY, sb.maxY);
  }
  return b;
}

function rectOf(a: { x: number; y: number }, b: { x: number; y: number }): Bounds {
  return { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
}

function polygonBounds(path: { x: number; y: number }[]): Bounds {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of path) {
    b.minX = Math.min(b.minX, p.x);
    b.minY = Math.min(b.minY, p.y);
    b.maxX = Math.max(b.maxX, p.x);
    b.maxY = Math.max(b.maxY, p.y);
  }
  return b;
}

function pointInPolygon(x: number, y: number, poly: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function preventDefault(e: Event) {
  e.preventDefault();
}

function clamp(v: number, min: number, max: number) {
  return Math.min(Math.max(v, min), max);
}

/** Apple Pencil などの高頻度入力を取りこぼさないよう、合体されたイベントを展開する */
function coalesced(e: PointerEvent): PointerEvent[] {
  const list = e.getCoalescedEvents?.();
  return list && list.length > 0 ? list : [e];
}
