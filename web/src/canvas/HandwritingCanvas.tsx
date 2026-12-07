import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { CloseIcon, CopyIcon, CutIcon, DeleteIcon, DuplicateIcon, StockIcon } from "../components/icons";
import { CanvasEngine, type EngineOptions } from "./engine";
import type { Stroke } from "./types";

type Callbacks = "onStrokeEnd" | "onErase" | "onTransform" | "onSelectionChange" | "onZoomChange" | "onRegion";

/** 選択中のストロークに対する操作（コピー・切り取り・複製・ストック） */
export type SelectionCommand = "copy" | "cut" | "duplicate" | "stock";

/** 親コンポーネントから呼べる操作（貼り付けなど） */
export interface CanvasApi {
  /** 画面の中心のキャンバス座標 */
  viewCenter(): { x: number; y: number };
  /** 次に届くストロークのうち、これらの id を選択状態にする */
  selectWhenAdded(ids: string[]): void;
}

interface Props extends Omit<EngineOptions, "onSelectionChange" | "onZoomChange"> {
  strokes: Stroke[];
  apiRef?: Ref<CanvasApi>;
  /** 渡すと、選択バーにコピーなどのボタンが出る（PC では Ctrl/⌘ + C・X・D も使える） */
  onSelectionCommand?: (command: SelectionCommand, strokes: Stroke[]) => void;
}

export function HandwritingCanvas({ strokes, apiRef, onSelectionCommand, ...options }: Props) {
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
    onRegion: (r) => optionsRef.current.onRegion?.(r),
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

  const {
    tool,
    color,
    size,
    penType,
    pressureCurve,
    smoothing,
    fingerDraws,
    fingerErase,
    background,
    gridSize,
    underlay,
    readOnly,
    regionMode,
    region,
  } = options;
  useEffect(() => {
    engineRef.current?.setOptions({
      tool,
      color,
      size,
      penType,
      pressureCurve,
      smoothing,
      fingerDraws,
      fingerErase,
      background,
      gridSize,
      underlay,
      readOnly,
      regionMode,
      region,
      ...callbacksRef.current,
    });
  }, [tool, color, size, penType, pressureCurve, smoothing, fingerDraws, fingerErase, background, gridSize, underlay, readOnly, regionMode, region]);

  useEffect(() => {
    engineRef.current?.setStrokes(strokes);
  }, [strokes]);

  useImperativeHandle(
    apiRef,
    () => ({
      viewCenter: () => engineRef.current?.viewCenter() ?? { x: 0, y: 0 },
      selectWhenAdded: (ids) => engineRef.current?.selectWhenAdded(ids),
    }),
    [],
  );

  const commandRef = useRef(onSelectionCommand);
  useLayoutEffect(() => {
    commandRef.current = onSelectionCommand;
  });
  const runCommand = (command: SelectionCommand) => {
    const engine = engineRef.current;
    const handler = commandRef.current;
    if (!engine || !handler) return;
    const selected = engine.getSelection();
    if (selected.length === 0) return;
    handler(command, selected);
    if (command === "cut") engine.deleteSelection();
  };
  const runCommandRef = useRef(runCommand);
  useLayoutEffect(() => {
    runCommandRef.current = runCommand;
  });

  // PC では Delete / Backspace で選択を削除、Esc で選択解除
  useEffect(() => {
    if (selectionCount === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea")) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === "Delete" || e.key === "Backspace") engineRef.current?.deleteSelection();
      else if (e.key === "Escape") engineRef.current?.clearSelection();
      else if (mod && (e.key === "c" || e.key === "x" || e.key === "d")) {
        e.preventDefault();
        runCommandRef.current(e.key === "c" ? "copy" : e.key === "x" ? "cut" : "duplicate");
      }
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
          <span className="label-medium selection-count">{selectionCount} 本を選択中</span>
          {onSelectionCommand && (
            <>
              <button className="sel-btn" onClick={() => runCommand("copy")} aria-label="コピー">
                <CopyIcon />
                <span>コピー</span>
              </button>
              <button className="sel-btn" onClick={() => runCommand("cut")} aria-label="切り取り">
                <CutIcon />
                <span>切り取り</span>
              </button>
              <button className="sel-btn" onClick={() => runCommand("duplicate")} aria-label="複製">
                <DuplicateIcon />
                <span>複製</span>
              </button>
              <button className="sel-btn" onClick={() => runCommand("stock")} aria-label="メモとしてストック">
                <StockIcon />
                <span>ストック</span>
              </button>
            </>
          )}
          <button className="sel-btn danger" onClick={() => engineRef.current?.deleteSelection()} aria-label="削除">
            <DeleteIcon />
            <span>削除</span>
          </button>
          <button className="sel-btn" onClick={() => engineRef.current?.clearSelection()} aria-label="選択を解除">
            <CloseIcon />
            <span>解除</span>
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
