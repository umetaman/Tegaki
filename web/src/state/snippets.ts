import { useCallback, useEffect, useState } from "react";
import type { StrokeSnippet } from "../canvas/clipboard";
import { clearStore, getAll, put, remove, STORE_SNIPPETS } from "../storage/db";

/** サイドバーにストックした手書きメモ（IndexedDB に保存） */
export interface Snippet extends StrokeSnippet {
  id: string;
  name: string;
  createdAt: number;
}

function defaultName(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `メモ ${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function useSnippets() {
  const [snippets, setSnippets] = useState<Snippet[]>([]);

  useEffect(() => {
    let cancelled = false;
    getAll<Snippet>(STORE_SNIPPETS)
      .then((list) => {
        if (!cancelled) setSnippets(list.sort((a, b) => b.createdAt - a.createdAt));
      })
      .catch(() => {
        // 読み込めなくても、新しくストックはできる
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const addSnippet = useCallback(async (snippet: StrokeSnippet) => {
    const now = new Date();
    const rec: Snippet = {
      id: `m${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name: defaultName(now),
      createdAt: now.getTime(),
      strokes: snippet.strokes,
      width: snippet.width,
      height: snippet.height,
    };
    await put(STORE_SNIPPETS, rec);
    setSnippets((prev) => [rec, ...prev]);
  }, []);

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
