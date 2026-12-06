import { strokeHit } from "./hitTest";
import { applyStrokeStyle, drawPageBackground, drawSegment, drawStroke, strokeBounds, widthAt } from "./render";
import {
  PAGE_HEIGHT,
  PAGE_WIDTH,
  type Background,
  type PenColor,
  type PenSize,
  type Point,
  type Stroke,
  type Tool,
} from "./types";

export interface EngineOptions {
  tool: Tool;
  color: PenColor;
  size: PenSize;
  /** true なら指でも描く（このとき移動は2本指） */
  fingerDraws: boolean;
  background: Background;
  onStrokeEnd: (stroke: Stroke) => void;
  onErase: (strokeIds: string[]) => void;
}

/** ツールバーの下にページ上端が来るようにする余白 */
const TOP_MARGIN = 84;
const SIDE_MARGIN = 24;
const BOTTOM_MARGIN = 120;
const DESK_COLOR = "#e7e9ed";
const ERASER_RADIUS = 10;

interface DrawingState {
  pointerId: number;
  pointerType: string;
  stroke: Stroke;
}

interface ErasingState {
  pointerId: number;
  last: { x: number; y: number } | null;
}

let idCounter = 0;
const newId = () => `s${Date.now().toString(36)}${(idCounter++).toString(36)}`;

/**
 * 手書きキャンバスの描画と入力処理。
 * React の再レンダリングとは切り離し、ネイティブの Pointer Events で直接扱う（遅延を抑えるため）。
 *
 * - base: 背景 + 確定済みストローク
 * - live: 書いている途中のストローク（毎回全体を描き直さない）
 */
export class CanvasEngine {
  private readonly baseCtx: CanvasRenderingContext2D;
  private readonly liveCtx: CanvasRenderingContext2D;
  private readonly resizeObserver: ResizeObserver;
  private dpr = 1;
  private viewW = 0;
  private viewH = 0;
  /** 画面左上に対応するページ座標（倍率は 1 固定） */
  private offset = { x: 0, y: -TOP_MARGIN };

  private strokes: Stroke[] = [];
  /** 消しゴムで消している途中（確定前）のストローク */
  private hidden = new Set<string>();
  private lastCommittedId: string | null = null;

  private drawing: DrawingState | null = null;
  private erasing: ErasingState | null = null;
  private touches = new Map<number, { x: number; y: number }>();
  private panLast: { x: number; y: number } | null = null;
  private penDown = false;
  private redrawRequested = false;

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
    const bgChanged = opts.background !== this.opts.background;
    this.opts = opts;
    if (bgChanged) this.requestRedraw();
  }

  setStrokes(strokes: Stroke[]) {
    if (strokes === this.strokes) return;
    const prev = this.strokes;
    this.strokes = strokes;
    this.hidden.clear();
    // 直前に自分で確定したストロークが末尾に追加されただけなら、base には描画済み
    const appendedOnlyMine =
      strokes.length === prev.length + 1 &&
      strokes[strokes.length - 1].id === this.lastCommittedId &&
      (prev.length === 0 || strokes[strokes.length - 2] === prev[prev.length - 1]);
    this.lastCommittedId = null;
    if (!appendedOnlyMine) this.requestRedraw();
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
    this.clampOffset();
    this.redraw();
  }

  private clampOffset() {
    const o = this.offset;
    if (this.viewW >= PAGE_WIDTH + SIDE_MARGIN * 2) {
      o.x = -(this.viewW - PAGE_WIDTH) / 2;
    } else {
      o.x = clamp(o.x, -SIDE_MARGIN, PAGE_WIDTH + SIDE_MARGIN - this.viewW);
    }
    o.y = clamp(o.y, -TOP_MARGIN, Math.max(-TOP_MARGIN, PAGE_HEIGHT + BOTTOM_MARGIN - this.viewH));
  }

  private applyPageTransform(ctx: CanvasRenderingContext2D) {
    const d = this.dpr;
    ctx.setTransform(d, 0, 0, d, -this.offset.x * d, -this.offset.y * d);
  }

  private requestRedraw() {
    if (this.redrawRequested) return;
    this.redrawRequested = true;
    requestAnimationFrame(() => {
      this.redrawRequested = false;
      this.redraw();
    });
  }

  private redraw() {
    const ctx = this.baseCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = DESK_COLOR;
    ctx.fillRect(0, 0, this.base.width, this.base.height);

    this.applyPageTransform(ctx);
    const visible = {
      minX: this.offset.x,
      minY: this.offset.y,
      maxX: this.offset.x + this.viewW,
      maxY: this.offset.y + this.viewH,
    };
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.12)";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    ctx.clip();
    drawPageBackground(ctx, this.opts.background, visible);
    for (const s of this.strokes) {
      if (this.hidden.has(s.id)) continue;
      const b = strokeBounds(s);
      if (b.maxX < visible.minX || b.minX > visible.maxX || b.maxY < visible.minY || b.minY > visible.maxY) {
        continue;
      }
      drawStroke(ctx, s);
    }
    ctx.restore();

    // パン中に書きかけのストロークがあれば live も描き直す
    this.redrawLive();
  }

  private clearLive() {
    const ctx = this.liveCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.live.width, this.live.height);
  }

  private redrawLive() {
    this.clearLive();
    if (!this.drawing) return;
    const ctx = this.liveCtx;
    this.applyPageTransform(ctx);
    drawStroke(ctx, this.drawing.stroke);
  }

  // ---------------------------------------------------------------- 入力

  private toPage(e: PointerEvent): Point {
    const rect = this.live.getBoundingClientRect();
    const x = e.clientX - rect.left + this.offset.x;
    const y = e.clientY - rect.top + this.offset.y;
    let p = 0.5;
    if (e.pointerType === "pen") p = e.pressure > 0 ? e.pressure : 0.1;
    return { x, y, p };
  }

  private onPointerDown = (e: PointerEvent) => {
    e.preventDefault();

    if (e.pointerType === "touch") {
      if (this.penDown) return; // ペンで書いている間の手のひらは無視
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.capture(e.pointerId);
      if (this.opts.fingerDraws && this.touches.size === 1 && !this.drawing && !this.erasing) {
        this.startInput(e, this.opts.tool);
        return;
      }
      // 2本目の指が来たら、指で書きかけていた線は取り消してパンに切り替える
      if (this.drawing?.pointerType === "touch") this.cancelDrawing();
      if (this.erasing && this.touches.has(this.erasing.pointerId)) this.finishErasing();
      this.panLast = this.touchCentroid();
      return;
    }

    if (e.pointerType === "mouse" && e.button !== 0) return;
    // ペン（またはマウス）優先: 指の操作はすべて中断
    if (this.drawing?.pointerType === "touch") this.cancelDrawing();
    this.touches.clear();
    this.panLast = null;
    if (this.drawing || this.erasing) return;

    if (e.pointerType === "pen") this.penDown = true;
    this.capture(e.pointerId);
    // ペンのサイドボタン／消しゴム端（buttons & 32）は消しゴムとして扱う
    const tool: Tool = e.buttons & 32 ? "eraser" : this.opts.tool;
    this.startInput(e, tool);
  };

  private startInput(e: PointerEvent, tool: Tool) {
    const pt = this.toPage(e);
    if (tool === "eraser") {
      this.erasing = { pointerId: e.pointerId, last: null };
      this.eraseAt(pt);
      return;
    }
    const stroke: Stroke = { id: newId(), points: [pt], color: this.opts.color, size: this.opts.size };
    this.drawing = { pointerId: e.pointerId, pointerType: e.pointerType, stroke };
    // タップした瞬間に点を表示
    const ctx = this.liveCtx;
    this.applyPageTransform(ctx);
    applyStrokeStyle(ctx, stroke);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, widthAt(stroke.size, pt.p) / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  private onPointerMove = (e: PointerEvent) => {
    if (this.drawing && e.pointerId === this.drawing.pointerId) {
      this.extendStroke(e);
      return;
    }
    if (this.erasing && e.pointerId === this.erasing.pointerId) {
      for (const ce of coalesced(e)) this.eraseAt(this.toPage(ce));
      return;
    }
    if (e.pointerType === "touch" && this.touches.has(e.pointerId)) {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!this.panLast) return;
      const c = this.touchCentroid();
      this.offset.x -= c.x - this.panLast.x;
      this.offset.y -= c.y - this.panLast.y;
      this.panLast = c;
      this.clampOffset();
      this.requestRedraw();
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === "pen") this.penDown = false;

    if (this.drawing && e.pointerId === this.drawing.pointerId) {
      this.commitDrawing();
    } else if (this.erasing && e.pointerId === this.erasing.pointerId) {
      this.finishErasing();
    }

    if (this.touches.delete(e.pointerId)) {
      this.panLast = this.touches.size > 0 && !this.drawing ? this.touchCentroid() : null;
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.offset.x += e.shiftKey ? e.deltaY : e.deltaX;
    this.offset.y += e.shiftKey ? 0 : e.deltaY;
    this.clampOffset();
    this.requestRedraw();
  };

  private capture(pointerId: number) {
    try {
      this.live.setPointerCapture(pointerId);
    } catch {
      // ポインターが既に離れている場合などは無視
    }
  }

  private touchCentroid() {
    let x = 0;
    let y = 0;
    for (const t of this.touches.values()) {
      x += t.x;
      y += t.y;
    }
    const n = Math.max(1, this.touches.size);
    return { x: x / n, y: y / n };
  }

  // ---------------------------------------------------------------- ペン

  private extendStroke(e: PointerEvent) {
    const d = this.drawing!;
    const pts = d.stroke.points;
    const ctx = this.liveCtx;
    this.applyPageTransform(ctx);
    applyStrokeStyle(ctx, d.stroke);
    for (const ce of coalesced(e)) {
      const pt = this.toPage(ce);
      const last = pts[pts.length - 1];
      const dx = pt.x - last.x;
      const dy = pt.y - last.y;
      if (dx * dx + dy * dy < 0.25) continue;
      pts.push(pt);
      // 1つ前の点を制御点とする区間はこれで確定するので描く
      drawSegment(ctx, d.stroke, pts.length - 2, false);
    }
  }

  private commitDrawing() {
    const d = this.drawing!;
    this.drawing = null;
    const stroke = d.stroke;
    const ctx = this.baseCtx;
    this.applyPageTransform(ctx);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    ctx.clip();
    drawStroke(ctx, stroke);
    ctx.restore();
    this.clearLive();
    this.lastCommittedId = stroke.id;
    this.opts.onStrokeEnd(stroke);
  }

  private cancelDrawing() {
    this.drawing = null;
    this.clearLive();
  }

  // ---------------------------------------------------------------- 消しゴム

  private eraseAt(pt: Point) {
    const er = this.erasing!;
    // 速く動かしたときに取りこぼさないよう、前回位置から補間して判定する
    const from = er.last ?? pt;
    const dist = Math.hypot(pt.x - from.x, pt.y - from.y);
    const steps = Math.max(1, Math.ceil(dist / (ERASER_RADIUS / 2)));
    let changed = false;
    for (let i = 1; i <= steps; i++) {
      const x = from.x + ((pt.x - from.x) * i) / steps;
      const y = from.y + ((pt.y - from.y) * i) / steps;
      for (const s of this.strokes) {
        if (this.hidden.has(s.id)) continue;
        if (strokeHit(s, x, y, ERASER_RADIUS)) {
          this.hidden.add(s.id);
          changed = true;
        }
      }
    }
    er.last = { x: pt.x, y: pt.y };
    if (changed) this.requestRedraw();
    this.drawEraserCursor(pt);
  }

  private drawEraserCursor(pt: Point) {
    this.clearLive();
    const ctx = this.liveCtx;
    this.applyPageTransform(ctx);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, ERASER_RADIUS, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(60,60,60,0.6)";
    ctx.stroke();
  }

  private finishErasing() {
    this.erasing = null;
    this.clearLive();
    if (this.hidden.size > 0) {
      // 1回のなぞりで消したストロークを1つの操作として確定（Undo の単位）
      this.opts.onErase([...this.hidden]);
    }
  }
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
