import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { fullImageUrl, type RefImage } from "../state/refImages";
import { CloseIcon, DeleteIcon, FitIcon } from "./icons";

interface Props {
  image: RefImage;
  onClose: () => void;
  onDelete: () => void;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const HEADER_H = 52;
const MIN_W = 200;
const MIN_H = 160;

/**
 * 参考画像のポップアップ。キャンバスを隠しきらないよう、動かせる小窓として表示する
 * （開いたまま手書きを続けられる）。
 * - ヘッダーをドラッグで移動、右下の角で大きさを変更
 * - 画像はピンチ／ホイールで拡大、ドラッグで移動、ダブルタップで全体表示に戻す
 */
export function RefViewer({ image, onClose, onDelete }: Props) {
  const [rect, setRect] = useState<Rect>(() => initialRect(image));
  const [zoom, setZoom] = useState({ s: 1, x: 0, y: 0 });
  const gesture = useRef<{
    kind: "move" | "resize";
    startX: number;
    startY: number;
    rect: Rect;
  } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; cx: number; cy: number; zoom: typeof zoom } | null>(null);
  const lastTap = useRef(0);

  const url = fullImageUrl(image);

  // ---- 窓の移動・大きさ変更
  const beginWindowGesture = (kind: "move" | "resize", e: ReactPointerEvent) => {
    if ((e.target as HTMLElement).closest("button") && kind === "move") return;
    e.preventDefault();
    e.stopPropagation();
    safeCapture(e);
    gesture.current = { kind, startX: e.clientX, startY: e.clientY, rect };
  };
  const onWindowMove = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const parent = (e.currentTarget as HTMLElement).closest(".workspace")?.getBoundingClientRect();
    const maxW = parent?.width ?? window.innerWidth;
    const maxH = parent?.height ?? window.innerHeight;
    if (g.kind === "move") {
      setRect({
        ...g.rect,
        x: clamp(g.rect.x + dx, -g.rect.w + 80, maxW - 80),
        y: clamp(g.rect.y + dy, 0, maxH - HEADER_H),
      });
    } else {
      setRect({ ...g.rect, w: clamp(g.rect.w + dx, MIN_W, maxW), h: clamp(g.rect.h + dy, MIN_H, maxH) });
    }
  };
  const endWindowGesture = () => {
    gesture.current = null;
  };

  // ---- 画像の拡大・移動
  const onImgDown = (e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    safeCapture(e);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      const now = performance.now();
      if (now - lastTap.current < 300) setZoom({ s: 1, x: 0, y: 0 });
      lastTap.current = now;
    }
    pinch.current = pinchState(pointers.current, zoom);
  };
  const onImgMove = (e: ReactPointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const start = pinch.current;
    const now = pinchState(pointers.current, zoom);
    if (!start || !now) return;
    const s = clamp((start.zoom.s * now.dist) / start.dist, 1, 8);
    const ratio = s / start.zoom.s;
    setZoom({
      s,
      x: now.cx - (start.cx - start.zoom.x) * ratio,
      y: now.cy - (start.cy - start.zoom.y) * ratio,
    });
  };
  const onImgUp = (e: ReactPointerEvent) => {
    pointers.current.delete(e.pointerId);
    pinch.current = pinchState(pointers.current, zoom);
    if (zoom.s <= 1.01) setZoom({ s: 1, x: 0, y: 0 });
  };
  const onWheel = (e: React.WheelEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const cx = e.clientX - r.left;
    const cy = e.clientY - r.top;
    const s = clamp(zoom.s * Math.exp(-e.deltaY * 0.0015), 1, 8);
    const ratio = s / zoom.s;
    setZoom(s <= 1.01 ? { s: 1, x: 0, y: 0 } : { s, x: cx - (cx - zoom.x) * ratio, y: cy - (cy - zoom.y) * ratio });
  };

  return (
    <div
      className="ref-viewer"
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
      role="dialog"
      aria-label={image.name}
      onPointerMove={onWindowMove}
      onPointerUp={endWindowGesture}
      onPointerCancel={endWindowGesture}
    >
      <header className="ref-viewer-header" onPointerDown={(e) => beginWindowGesture("move", e)}>
        <span className="title-small ref-viewer-title">{image.name}</span>
        <button className="icon-btn" onClick={() => setZoom({ s: 1, x: 0, y: 0 })} aria-label="全体を表示" disabled={zoom.s === 1}>
          <FitIcon />
        </button>
        <button className="icon-btn" onClick={onDelete} aria-label="この画像を削除">
          <DeleteIcon />
        </button>
        <button className="icon-btn" onClick={onClose} aria-label="閉じる">
          <CloseIcon />
        </button>
      </header>
      <div
        className="ref-viewer-body"
        onPointerDown={onImgDown}
        onPointerMove={onImgMove}
        onPointerUp={onImgUp}
        onPointerCancel={onImgUp}
        onWheel={onWheel}
      >
        {(
          <img
            src={url}
            alt={image.name}
            draggable={false}
            style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})` }}
          />
        )}
      </div>
      <div className="ref-viewer-resize" onPointerDown={(e) => beginWindowGesture("resize", e)} aria-hidden="true" />
    </div>
  );
}

function safeCapture(e: ReactPointerEvent) {
  try {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  } catch {
    // ポインターが既に離れている場合などは無視
  }
}

function pinchState(map: Map<number, { x: number; y: number }>, zoom: { s: number; x: number; y: number }) {
  const pts = [...map.values()];
  if (pts.length === 0) return null;
  const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
  const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const dist = pts.length >= 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 1;
  // 1本指のときは dist を固定にして、移動だけになるようにする
  return { dist: Math.max(1, dist), cx, cy, zoom };
}

function initialRect(image: RefImage): Rect {
  const w = 380;
  const imgH = (w * image.height) / image.width;
  const h = clamp(imgH + HEADER_H, MIN_H, Math.max(MIN_H, window.innerHeight * 0.6));
  return { x: 16, y: 92, w, h };
}

function clamp(v: number, min: number, max: number) {
  return Math.min(Math.max(v, min), Math.max(min, max));
}
