import { useCallback, useEffect, useRef, useState } from "react";
import type { Stroke } from "../canvas/types";
import { clearStore, get, getAll, put, remove, STORE_REF_IMAGES } from "../storage/db";
import { projectOf } from "./projects";

/** IndexedDB に保存する参考画像 */
interface RefImageRecord {
  id: string;
  /** 属するプロジェクト（プロジェクト機能より前のデータにはない） */
  projectId?: string;
  name: string;
  createdAt: number;
  width: number;
  height: number;
  image: Blob;
  thumb: Blob;
  /** 画像への手書きの書き込み（画像の座標系） */
  strokes?: Stroke[];
}

/** 画面で使う参考画像（サムネイルは object URL にしてある） */
export interface RefImage {
  id: string;
  name: string;
  createdAt: number;
  width: number;
  height: number;
  image: Blob;
  thumbUrl: string;
  strokes: Stroke[];
}

const fullUrls = new Map<string, string>();

/** 拡大表示用の object URL（画像ごとに1つ作って使い回し、削除時に解放する） */
export function fullImageUrl(img: RefImage): string {
  let url = fullUrls.get(img.id);
  if (!url) {
    url = URL.createObjectURL(img.image);
    fullUrls.set(img.id, url);
  }
  return url;
}

const MAX_IMAGE_SIDE = 2400;
const THUMB_SIDE = 320;

async function decode(file: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file);
    } catch {
      // HTMLImageElement で再挑戦
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function resizeToBlob(
  src: CanvasImageSource & { width: number; height: number },
  maxSide: number,
  type: string,
  quality: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, maxSide / Math.max(src.width, src.height));
  const width = Math.max(1, Math.round(src.width * scale));
  const height = Math.max(1, Math.round(src.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  if (type === "image/jpeg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(src, 0, 0, width, height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve({ blob, width, height }) : reject(new Error("画像を変換できませんでした"))), type, quality),
  );
}

/** 大きすぎる写真は縮小して保存容量を抑える（透過のある PNG はそのまま PNG で） */
async function processFile(file: File, projectId: string): Promise<RefImageRecord> {
  const src = await decode(file);
  const type = file.type === "image/png" ? "image/png" : "image/jpeg";
  const main = await resizeToBlob(src, MAX_IMAGE_SIDE, type, 0.9);
  const thumb = await resizeToBlob(src, THUMB_SIDE, "image/jpeg", 0.8);
  if ("close" in src && typeof src.close === "function") src.close();
  return {
    id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    projectId,
    name: file.name || "画像",
    createdAt: Date.now(),
    width: main.width,
    height: main.height,
    image: main.blob,
    thumb: thumb.blob,
  };
}

function toView(r: RefImageRecord): RefImage {
  return {
    id: r.id,
    name: r.name,
    createdAt: r.createdAt,
    width: r.width,
    height: r.height,
    image: r.image,
    thumbUrl: URL.createObjectURL(r.thumb),
    strokes: r.strokes ?? [],
  };
}

/** 開いているプロジェクトの参考画像の一覧（IndexedDB に保存。オフラインでも見られる） */
export function useRefImages(projectId: string | null) {
  const [images, setImages] = useState<RefImage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const imagesRef = useRef<RefImage[]>([]);
  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    getAll<RefImageRecord>(STORE_REF_IMAGES)
      .then((records) => {
        if (cancelled) return;
        setImages(
          records
            .filter((r) => projectOf(r) === projectId)
            .sort((a, b) => b.createdAt - a.createdAt)
            .map(toView),
        );
      })
      .catch(() => setError("保存した参考画像を読み込めませんでした"));
    return () => {
      cancelled = true;
      for (const img of imagesRef.current) URL.revokeObjectURL(img.thumbUrl);
      setImages([]);
    };
  }, [projectId]);

  const addFiles = useCallback(async (files: File[]) => {
    if (!projectId) return { added: 0, failed: files.length };
    const added: RefImage[] = [];
    let failed = 0;
    for (const f of files) {
      if (!f.type.startsWith("image/")) {
        failed++;
        continue;
      }
      try {
        const rec = await processFile(f, projectId);
        await put(STORE_REF_IMAGES, rec);
        added.push(toView(rec));
      } catch {
        failed++;
      }
    }
    if (added.length > 0) setImages((prev) => [...added.reverse(), ...prev]);
    return { added: added.length, failed };
  }, [projectId]);

  const removeImage = useCallback(async (id: string) => {
    await remove(STORE_REF_IMAGES, id);
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.thumbUrl);
      const full = fullUrls.get(id);
      if (full) {
        URL.revokeObjectURL(full);
        fullUrls.delete(id);
      }
      return prev.filter((i) => i.id !== id);
    });
  }, []);

  /** 書き込みを保存する（画像とサムネイルはそのまま） */
  const updateStrokes = useCallback(async (id: string, strokes: Stroke[]) => {
    setImages((prev) => prev.map((i) => (i.id === id ? { ...i, strokes } : i)));
    const rec = await get<RefImageRecord>(STORE_REF_IMAGES, id);
    if (rec) await put(STORE_REF_IMAGES, { ...rec, strokes });
  }, []);

  /** すべてのプロジェクトの参考画像を削除する（書き込みも含む） */
  const clearAll = useCallback(async () => {
    await clearStore(STORE_REF_IMAGES);
    setImages((prev) => {
      for (const img of prev) URL.revokeObjectURL(img.thumbUrl);
      for (const url of fullUrls.values()) URL.revokeObjectURL(url);
      fullUrls.clear();
      return [];
    });
  }, []);

  return { images, error, addFiles, removeImage, updateStrokes, clearAll };
}
