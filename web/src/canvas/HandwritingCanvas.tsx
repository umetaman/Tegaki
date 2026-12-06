import { useEffect, useLayoutEffect, useRef } from "react";
import { CanvasEngine, type EngineOptions } from "./engine";
import type { Stroke } from "./types";

interface Props extends EngineOptions {
  strokes: Stroke[];
}

export function HandwritingCanvas({ strokes, ...options }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<CanvasEngine | null>(null);
  const optionsRef = useRef(options);
  useLayoutEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => {
    // コールバックは常に最新の props を参照する
    const engine = new CanvasEngine(containerRef.current!, baseRef.current!, liveRef.current!, {
      ...optionsRef.current,
      onStrokeEnd: (s) => optionsRef.current.onStrokeEnd(s),
      onErase: (ids) => optionsRef.current.onErase(ids),
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const { tool, color, size, fingerDraws, background } = options;
  useEffect(() => {
    engineRef.current?.setOptions({
      tool,
      color,
      size,
      fingerDraws,
      background,
      onStrokeEnd: (s) => optionsRef.current.onStrokeEnd(s),
      onErase: (ids) => optionsRef.current.onErase(ids),
    });
  }, [tool, color, size, fingerDraws, background]);

  useEffect(() => {
    engineRef.current?.setStrokes(strokes);
  }, [strokes]);

  return (
    <div ref={containerRef} className="canvas-container">
      <canvas ref={baseRef} className="canvas-layer" />
      <canvas ref={liveRef} className="canvas-layer canvas-input" />
    </div>
  );
}
