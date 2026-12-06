import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { HandwritingCanvas } from "../canvas/HandwritingCanvas";
import type { EngineOptions } from "../canvas/engine";
import type { Stroke } from "../canvas/types";
import { fullImageUrl, type RefImage } from "../state/refImages";
import { CloseIcon, DeleteIcon, EditIcon, RedoIcon, UndoIcon } from "./icons";

/** 書き込みに使うペンの設定（メインのツールバーで選んだものをそのまま使う） */
export type PenOptions = Pick<
  EngineOptions,
  "tool" | "color" | "size" | "penType" | "pressureCurve" | "smoothing" | "fingerDraws" | "fingerErase"
>;

interface Props {
  image: RefImage;
  pen: PenOptions;
  onClose: () => void;
  onDelete: () => void;
  onStrokesChange: (strokes: Stroke[]) => void;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface History {
  strokes: Stroke[];
  past: Stroke[][];
  future: Stroke[][];
}

type Underlay = NonNullable<EngineOptions["underlay"]>;

const HEADER_H = 52;
const MIN_W = 240;
const MIN_H = 180;
const MAX_HISTORY = 100;

/**
 * 参考画像のポップアップ。キャンバスを隠しきらないよう、動かせる小窓として表示する
 * （開いたまま手書きを続けられる）。
 * - ヘッダーをドラッグで移動、右下の角で大きさを変更
 * - 画像はピンチ／ホイールで拡大、ドラッグで移動、倍率表示のタップで全体表示に戻す
 * - 「書き込み」をオンにすると、メインと同じペンで画像に手書きできる（画像と一緒に端末に保存）
 */
export function RefViewer({ image, pen, onClose, onDelete, onStrokesChange }: Props) {
  const [rect, setRect] = useState<Rect>(() => initialRect(image));
  const [annotating, setAnnotating] = useState(false);
  const [underlay, setUnderlay] = useState<Underlay | null>(null);
  const [hist, setHist] = useState<History>(() => ({ strokes: image.strokes, past: [], future: [] }));
  const gesture = useRef<{
    kind: "move" | "resize";
    startX: number;
    startY: number;
    rect: Rect;
  } | null>(null);

  const url = fullImageUrl(image);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.src = url;
    img
      .decode()
      .then(() => {
        if (!cancelled) setUnderlay({ image: img, width: image.width, height: image.height });
      })
      .catch(() => {
        // 読み込めない画像は空のまま表示する
      });
    return () => {
      cancelled = true;
    };
  }, [url, image.width, image.height]);

  // 書き込みが変わったら保存する（開いた直後の初期値では保存しない）
  const savedStrokes = useRef(image.strokes);
  useEffect(() => {
    if (hist.strokes === savedStrokes.current) return;
    savedStrokes.current = hist.strokes;
    onStrokesChange(hist.strokes);
  }, [hist.strokes, onStrokesChange]);

  const commit = (next: (strokes: Stroke[]) => Stroke[]) =>
    setHist((h) => ({ strokes: next(h.strokes), past: [...h.past, h.strokes].slice(-MAX_HISTORY), future: [] }));
  const undo = () =>
    setHist((h) =>
      h.past.length === 0
        ? h
        : { strokes: h.past[h.past.length - 1], past: h.past.slice(0, -1), future: [h.strokes, ...h.future] },
    );
  const redo = () =>
    setHist((h) =>
      h.future.length === 0 ? h : { strokes: h.future[0], past: [...h.past, h.strokes], future: h.future.slice(1) },
    );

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

  return (
    <div
      className={`ref-viewer ${annotating ? "annotating" : ""}`}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
      role="dialog"
      aria-label={image.name}
      onPointerMove={onWindowMove}
      onPointerUp={endWindowGesture}
      onPointerCancel={endWindowGesture}
    >
      <header className="ref-viewer-header" onPointerDown={(e) => beginWindowGesture("move", e)}>
        <span className="title-small ref-viewer-title">{image.name}</span>
        <button
          className={`icon-btn ${annotating ? "active" : ""}`}
          onClick={() => setAnnotating((v) => !v)}
          aria-label="書き込み"
          aria-pressed={annotating}
          title={annotating ? "書き込みを終える" : "画像に書き込む"}
        >
          <EditIcon />
        </button>
        {annotating && (
          <>
            <button className="icon-btn" onClick={undo} disabled={hist.past.length === 0} aria-label="書き込みを元に戻す">
              <UndoIcon />
            </button>
            <button className="icon-btn" onClick={redo} disabled={hist.future.length === 0} aria-label="書き込みをやり直す">
              <RedoIcon />
            </button>
          </>
        )}
        {!annotating && (
          <button className="icon-btn" onClick={onDelete} aria-label="この画像を削除">
            <DeleteIcon />
          </button>
        )}
        <button className="icon-btn" onClick={onClose} aria-label="閉じる">
          <CloseIcon />
        </button>
      </header>
      <div className="ref-viewer-body">
        <HandwritingCanvas
          strokes={hist.strokes}
          {...pen}
          background="plain"
          gridSize={40}
          underlay={underlay}
          readOnly={!annotating}
          onStrokeEnd={(s) => commit((prev) => [...prev, s])}
          onErase={(ids) => {
            const set = new Set(ids);
            commit((prev) => prev.filter((s) => !set.has(s.id)));
          }}
          onTransform={(changed) => {
            const map = new Map(changed.map((s) => [s.id, s]));
            commit((prev) => prev.map((s) => map.get(s.id) ?? s));
          }}
        />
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

function initialRect(image: RefImage): Rect {
  const w = 420;
  const imgH = (w * image.height) / image.width;
  const h = clamp(imgH + HEADER_H, MIN_H, Math.max(MIN_H, window.innerHeight * 0.6));
  return { x: 16, y: 92, w, h };
}

function clamp(v: number, min: number, max: number) {
  return Math.min(Math.max(v, min), Math.max(min, max));
}
