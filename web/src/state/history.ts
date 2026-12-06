import { useCallback, useEffect, useRef, useState } from "react";
import { clearStore, getAll, put, remove, STORE_HISTORY } from "../storage/db";

/** 変換の履歴の1件（IndexedDB に保存。端末の外には出さない） */
export interface HistoryEntry {
  id: string;
  projectId: string;
  createdAt: number;
  templateId: string;
  templateName: string;
  markdown: string;
  provider: string;
  model: string;
  truncated: boolean;
  /** 変換に使った追加の指示（なければ空） */
  instructions: string;
  /** 変換した手書きの画像（PNG の data URL）。再変換と一覧のサムネイルに使う */
  image: string;
}

const newId = () => `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** 開いているプロジェクトの変換の履歴（新しい順） */
export function useHistory(projectId: string | null) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const entriesRef = useRef<HistoryEntry[]>([]);
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    getAll<HistoryEntry>(STORE_HISTORY)
      .then((list) => {
        if (!cancelled) setEntries(list.filter((e) => e.projectId === projectId).sort((a, b) => b.createdAt - a.createdAt));
      })
      .catch(() => {
        if (!cancelled) setEntries([]);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const addEntry = useCallback(async (entry: Omit<HistoryEntry, "id">) => {
    const rec: HistoryEntry = { ...entry, id: newId() };
    await put(STORE_HISTORY, rec);
    setEntries((prev) => (rec.projectId === projectId ? [rec, ...prev] : prev));
    return rec;
  }, [projectId]);

  /** 結果パネルで編集した Markdown を履歴にも反映する */
  const updateMarkdown = useCallback(async (id: string, markdown: string) => {
    const target = entriesRef.current.find((e) => e.id === id);
    if (!target || target.markdown === markdown) return;
    const next = { ...target, markdown };
    entriesRef.current = entriesRef.current.map((e) => (e.id === id ? next : e));
    setEntries(entriesRef.current);
    await put(STORE_HISTORY, next);
  }, []);

  const removeEntry = useCallback(async (id: string) => {
    await remove(STORE_HISTORY, id);
    setEntries((prev) => prev.filter((e) => e.id !== id));
  }, []);

  /** すべてのプロジェクトの履歴を消す */
  const clearAll = useCallback(async () => {
    await clearStore(STORE_HISTORY);
    setEntries([]);
  }, []);

  return { entries, addEntry, updateMarkdown, removeEntry, clearAll };
}

/** すべてのプロジェクトの履歴の件数（設定画面の表示用） */
export async function countAllHistory(): Promise<number> {
  return (await getAll<HistoryEntry>(STORE_HISTORY)).length;
}
