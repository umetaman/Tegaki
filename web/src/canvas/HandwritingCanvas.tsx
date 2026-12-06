import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CloseIcon, DeleteIcon } from "../components/icons";
import { CanvasEngine, type EngineOptions } from "./engine";
import type { Stroke } from "./types";

type Callbacks = "onStrokeEnd" | "onErase" | "onTransform" | "onSelectionChange" | "onZoomChange";

interface Props extends Omit<EngineOptions, "onSelectionChange" | "onZoomChange"> {
  strokes: Stroke[];
}

export function HandwritingCanvas({ strokes, ...options }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<CanvasEngine | null>(null);
  const optionsRef = useRef(options);
  const [selectionCount, setSelectionCount] = useState(0);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    optionsRef.current = options;
  });

  // コールバックは常に最新の props を参照する
  const callbacks: Pick<EngineOptions, Callbacks> = {
    onStrokeEnd: (s) => optionsRef.current.onStrokeEnd(s),
    onErase: (ids) => optionsRef.current.onErase(ids),
    onTransform: (s) => optionsRef.current.onTransform(s),
    onSelectionChange: setSelectionCount,
    onZoomChange: setZoom,
  };
  const callbacksRef = useRef(callbacks);

  useEffect(() => {
    const engine = new CanvasEngine(containerRef.current!, baseRef.current!, liveRef.current!, {
      ...optionsRef.current,
      ...callbacksRef.current,
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const { tool, color, size, penType, pressureCurve, smoothing, fingerDraws, background, gridSize, underlay, readOnly } = options;
  useEffect(() => {
    engineRef.current?.setOptions({
      tool,
      color,
      size,
      penType,
      pressureCurve,
      smoothing,
      fingerDraws,
      background,
      gridSize,
      underlay,
      readOnly,
      ...callbacksRef.current,
    });
  }, [tool, color, size, penType, pressureCurve, smoothing, fingerDraws, background, gridSize, underlay, readOnly]);

  useEffect(() => {
    engineRef.current?.setStrokes(strokes);
  }, [strokes]);

  // PC では Delete / Backspace で選択を削除、Esc で選択解除
  useEffect(() => {
    if (selectionCount === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea")) return;
      if (e.key === "Delete" || e.key === "Backspace") engineRef.current?.deleteSelection();
      else if (e.key === "Escape") engineRef.current?.clearSelection();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectionCount]);

  return (
    <div ref={containerRef} className="canvas-container">
      <canvas ref={baseRef} className="canvas-layer" />
      <canvas ref={liveRef} className="canvas-layer canvas-input" />
      {selectionCount > 0 && (
        <div className="selection-bar" role="toolbar" aria-label="選択中の操作">
          <span className="label-medium">{selectionCount} 本を選択中</span>
          <button className="btn btn-text btn-danger" onClick={() => engineRef.current?.deleteSelection()}>
            <DeleteIcon />
            削除
          </button>
          <button className="btn btn-text" onClick={() => engineRef.current?.clearSelection()}>
            <CloseIcon />
            解除
          </button>
        </div>
      )}
      <button
        className="chip zoom-chip"
        onClick={() => engineRef.current?.resetZoom()}
        aria-label={`表示倍率 ${Math.round(zoom * 100)}%（タップで${options.underlay ? "全体表示" : " 100% "}に戻す）`}
      >
        {Math.round(zoom * 100)}%
      </button>
    </div>
  );
}
