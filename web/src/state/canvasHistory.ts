import type { Stroke } from "../canvas/types";

const HISTORY_LIMIT = 200;

/** 開いているプロジェクトのキャンバスと、その Undo / Redo 履歴（履歴はメモリ上だけ） */
export interface CanvasState {
  projectId: string | null;
  strokes: Stroke[];
  undo: Stroke[][];
  redo: Stroke[][];
}

export type CanvasAction =
  /** プロジェクトを開く（履歴は空にする） */
  | { type: "load"; projectId: string; strokes: Stroke[] }
  | { type: "addStroke"; stroke: Stroke }
  /** 貼り付け（まとめて1回の Undo で戻せる） */
  | { type: "addStrokes"; strokes: Stroke[] }
  | { type: "erase"; ids: string[] }
  | { type: "replaceStrokes"; strokes: Stroke[] }
  | { type: "clear" }
  | { type: "undo" }
  | { type: "redo" };

export const initialCanvasState: CanvasState = { projectId: null, strokes: [], undo: [], redo: [] };

/** ストロークを変更し、変更前の状態を Undo 履歴に積む */
function commit(state: CanvasState, strokes: Stroke[]): CanvasState {
  if (strokes === state.strokes) return state;
  return { ...state, strokes, undo: [...state.undo, state.strokes].slice(-HISTORY_LIMIT), redo: [] };
}

export function canvasReducer(state: CanvasState, action: CanvasAction): CanvasState {
  switch (action.type) {
    case "load":
      return { projectId: action.projectId, strokes: action.strokes, undo: [], redo: [] };
    case "addStroke":
      return commit(state, [...state.strokes, action.stroke]);
    case "addStrokes":
      return action.strokes.length === 0 ? state : commit(state, [...state.strokes, ...action.strokes]);
    case "erase": {
      const ids = new Set(action.ids);
      const next = state.strokes.filter((s) => !ids.has(s.id));
      return next.length === state.strokes.length ? state : commit(state, next);
    }
    case "replaceStrokes": {
      const byId = new Map(action.strokes.map((s) => [s.id, s]));
      return commit(state, state.strokes.map((s) => byId.get(s.id) ?? s));
    }
    case "clear":
      return state.strokes.length === 0 ? state : commit(state, []);
    case "undo": {
      const prev = state.undo[state.undo.length - 1];
      if (!prev) return state;
      return { ...state, strokes: prev, undo: state.undo.slice(0, -1), redo: [...state.redo, state.strokes] };
    }
    case "redo": {
      const next = state.redo[state.redo.length - 1];
      if (!next) return state;
      return { ...state, strokes: next, undo: [...state.undo, state.strokes], redo: state.redo.slice(0, -1) };
    }
  }
}
