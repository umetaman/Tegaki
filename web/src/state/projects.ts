import { useCallback, useEffect, useRef, useState } from "react";
import { decodeStroke, encodeStroke, type StoredStroke } from "../canvas/strokeCodec";
import type { Stroke } from "../canvas/types";
import { getAll, put, remove, STORE_HISTORY, STORE_PROJECTS, STORE_REF_IMAGES, STORE_SNIPPETS } from "../storage/db";

/** プロジェクト = 1つの無制限キャンバス + 参考画像 + 手書きメモ */
export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  strokes: Stroke[];
}

/**
 * プロジェクト機能より前に保存された参考画像・メモ（projectId を持たない）は、このプロジェクトのものとして扱う。
 * 初めて起動したときに作るプロジェクトもこの id にする。
 */
export const LEGACY_PROJECT_ID = "p-default";

/** IndexedDB に保存する形（点は Float32Array にまとめる。canvas/strokeCodec.ts） */
interface StoredProject extends Omit<Project, "strokes"> {
  strokes: (StoredStroke | Stroke)[];
}

const toRecord = (p: Project): StoredProject => ({ ...p, strokes: p.strokes.map(encodeStroke) });
const fromRecord = (r: StoredProject): Project => ({ ...r, strokes: r.strokes.map(decodeStroke) });
const putProject = (p: Project) => put(STORE_PROJECTS, toRecord(p));

const CURRENT_KEY = "tegaki.currentProject.v1";

const newProjectId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** レコードの projectId（古いデータは LEGACY_PROJECT_ID） */
export function projectOf(rec: { projectId?: string }): string {
  return rec.projectId ?? LEGACY_PROJECT_ID;
}

function nextName(projects: Project[]) {
  const used = new Set(projects.map((p) => p.name));
  for (let n = projects.length + 1; ; n++) {
    const name = `プロジェクト ${n}`;
    if (!used.has(name)) return name;
  }
}

function loadCurrentId(): string | null {
  try {
    return localStorage.getItem(CURRENT_KEY);
  } catch {
    return null;
  }
}

function saveCurrentId(id: string) {
  try {
    localStorage.setItem(CURRENT_KEY, id);
  } catch {
    // 保存できなくても動作は続ける
  }
}

/** プロジェクトに属する参考画像・メモ・変換の履歴をまとめて削除する */
async function deleteProjectData(projectId: string) {
  for (const store of [STORE_REF_IMAGES, STORE_SNIPPETS, STORE_HISTORY]) {
    const recs = await getAll<{ id: string; projectId?: string }>(store);
    for (const r of recs) if (projectOf(r) === projectId) await remove(store, r.id);
  }
}

export function useProjects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const projectsRef = useRef<Project[]>([]);
  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let list = (await getAll<StoredProject>(STORE_PROJECTS).catch(() => [] as StoredProject[])).map(fromRecord);
      if (list.length === 0) {
        const now = Date.now();
        const first: Project = { id: LEGACY_PROJECT_ID, name: "プロジェクト 1", createdAt: now, updatedAt: now, strokes: [] };
        await putProject(first).catch(() => {});
        list = [first];
      }
      if (cancelled) return;
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      const saved = loadCurrentId();
      const current = list.find((p) => p.id === saved) ?? list[0];
      setProjects(list);
      setCurrentId(current.id);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const select = useCallback((id: string) => {
    setCurrentId(id);
    saveCurrentId(id);
  }, []);

  const create = useCallback(async () => {
    const now = Date.now();
    const p: Project = { id: newProjectId(), name: nextName(projectsRef.current), createdAt: now, updatedAt: now, strokes: [] };
    await putProject(p);
    setProjects((prev) => [p, ...prev]);
    return p;
  }, []);

  const rename = useCallback(async (id: string, name: string) => {
    const target = projectsRef.current.find((p) => p.id === id);
    const trimmed = name.trim();
    if (!target || !trimmed) return;
    const next = { ...target, name: trimmed };
    await putProject(next);
    setProjects((prev) => prev.map((p) => (p.id === id ? next : p)));
  }, []);

  /** キャンバスの内容を保存する（自動保存から呼ぶ） */
  const saveStrokes = useCallback(async (id: string, strokes: Stroke[]) => {
    const target = projectsRef.current.find((p) => p.id === id);
    if (!target || target.strokes === strokes) return;
    const next = { ...target, strokes, updatedAt: Date.now() };
    projectsRef.current = projectsRef.current.map((p) => (p.id === id ? next : p));
    setProjects(projectsRef.current);
    await putProject(next);
  }, []);

  /** プロジェクトを、その参考画像・メモごと削除する。最後の1つを消したら空のプロジェクトを作る。次に開くプロジェクトを返す */
  const removeProject = useCallback(async (id: string): Promise<Project> => {
    await remove(STORE_PROJECTS, id);
    await deleteProjectData(id);
    let rest = projectsRef.current.filter((p) => p.id !== id);
    if (rest.length === 0) {
      const now = Date.now();
      const p: Project = { id: newProjectId(), name: "プロジェクト 1", createdAt: now, updatedAt: now, strokes: [] };
      await putProject(p);
      rest = [p];
    }
    projectsRef.current = rest;
    setProjects(rest);
    return rest[0];
  }, []);

  return { projects, currentId, ready, select, create, rename, saveStrokes, removeProject };
}
