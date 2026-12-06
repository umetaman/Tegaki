import type { Page, Stroke } from "../canvas/types";

const HISTORY_LIMIT = 200;

export interface PageEntry {
  page: Page;
  undo: Stroke[][];
  redo: Stroke[][];
}

export interface PagesState {
  pages: PageEntry[];
  currentId: string;
}

export type PagesAction =
  | { type: "addStroke"; stroke: Stroke }
  /** 貼り付け（まとめて1回の Undo で戻せる） */
  | { type: "addStrokes"; strokes: Stroke[] }
  | { type: "erase"; ids: string[] }
  | { type: "replaceStrokes"; strokes: Stroke[] }
  | { type: "clear" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "newPage" }
  | { type: "selectPage"; id: string };

const newPageId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function createPage(): PageEntry {
  const now = Date.now();
  return { page: { id: newPageId(), strokes: [], createdAt: now, updatedAt: now }, undo: [], redo: [] };
}

export function initPagesState(): PagesState {
  const first = createPage();
  return { pages: [first], currentId: first.page.id };
}

/** ストロークを変更し、変更前の状態を Undo 履歴に積む */
function commit(entry: PageEntry, strokes: Stroke[]): PageEntry {
  if (strokes === entry.page.strokes) return entry;
  return {
    page: { ...entry.page, strokes, updatedAt: Date.now() },
    undo: [...entry.undo, entry.page.strokes].slice(-HISTORY_LIMIT),
    redo: [],
  };
}

function updateCurrent(state: PagesState, fn: (e: PageEntry) => PageEntry): PagesState {
  return {
    ...state,
    pages: state.pages.map((e) => (e.page.id === state.currentId ? fn(e) : e)),
  };
}

export function pagesReducer(state: PagesState, action: PagesAction): PagesState {
  switch (action.type) {
    case "addStroke":
      return updateCurrent(state, (e) => commit(e, [...e.page.strokes, action.stroke]));
    case "addStrokes":
      if (action.strokes.length === 0) return state;
      return updateCurrent(state, (e) => commit(e, [...e.page.strokes, ...action.strokes]));
    case "erase": {
      const ids = new Set(action.ids);
      return updateCurrent(state, (e) => {
        const next = e.page.strokes.filter((s) => !ids.has(s.id));
        return next.length === e.page.strokes.length ? e : commit(e, next);
      });
    }
    case "replaceStrokes": {
      const byId = new Map(action.strokes.map((s) => [s.id, s]));
      return updateCurrent(state, (e) => commit(e, e.page.strokes.map((s) => byId.get(s.id) ?? s)));
    }
    case "clear":
      return updateCurrent(state, (e) => (e.page.strokes.length === 0 ? e : commit(e, [])));
    case "undo":
      return updateCurrent(state, (e) => {
        const prev = e.undo[e.undo.length - 1];
        if (!prev) return e;
        return {
          page: { ...e.page, strokes: prev, updatedAt: Date.now() },
          undo: e.undo.slice(0, -1),
          redo: [...e.redo, e.page.strokes],
        };
      });
    case "redo":
      return updateCurrent(state, (e) => {
        const next = e.redo[e.redo.length - 1];
        if (!next) return e;
        return {
          page: { ...e.page, strokes: next, updatedAt: Date.now() },
          undo: [...e.undo, e.page.strokes],
          redo: e.redo.slice(0, -1),
        };
      });
    case "newPage": {
      const entry = createPage();
      return { pages: [...state.pages, entry], currentId: entry.page.id };
    }
    case "selectPage":
      return state.pages.some((e) => e.page.id === action.id) ? { ...state, currentId: action.id } : state;
  }
}
