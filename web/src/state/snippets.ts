import { useCallback, useEffect, useState } from "react";
import type { StrokeSnippet } from "../canvas/clipboard";
import { clearStore, getAll, put, remove, STORE_SNIPPETS } from "../storage/db";
import { projectOf } from "./projects";

/** サイドバーにストックした手書きメモ（IndexedDB に保存） */
export interface Snippet extends StrokeSnippet {
  id: string;
  /** 属するプロジェクト（プロジェクト機能より前のデータにはない） */
  projectId?: string;
  name: string;
  createdAt: number;
}

function defaultName(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `メモ ${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 開いているプロジェクトの手書きメモ */
export function useSnippets(projectId: string | null) {
  const [snippets, setSnippets] = useState<Snippet[]>([]);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    getAll<Snippet>(STORE_SNIPPETS)
      .then((list) => {
        if (!cancelled) {
          setSnippets(list.filter((s) => projectOf(s) === projectId).sort((a, b) => b.createdAt - a.createdAt));
        }
      })
      .catch(() => {
        // 読み込めなくても、新しくストックはできる
      });
    return () => {
      cancelled = true;
      setSnippets([]);
    };
  }, [projectId]);

  const addSnippet = useCallback(async (snippet: StrokeSnippet) => {
    if (!projectId) return;
    const now = new Date();
    const rec: Snippet = {
      id: `m${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      projectId,
      name: defaultName(now),
      createdAt: now.getTime(),
      strokes: snippet.strokes,
      width: snippet.width,
      height: snippet.height,
    };
    await put(STORE_SNIPPETS, rec);
    setSnippets((prev) => [rec, ...prev]);
  }, [projectId]);

  const removeSnippet = useCallback(async (id: string) => {
    await remove(STORE_SNIPPETS, id);
    setSnippets((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const clearSnippets = useCallback(async () => {
    await clearStore(STORE_SNIPPETS);
    setSnippets([]);
  }, []);

  return { snippets, addSnippet, removeSnippet, clearSnippets };
}
