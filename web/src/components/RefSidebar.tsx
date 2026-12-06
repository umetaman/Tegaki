import { useEffect, useRef, useState, type DragEvent } from "react";
import { drawStroke } from "../canvas/render";
import type { RefImage } from "../state/refImages";
import type { Snippet } from "../state/snippets";
import { AddPhotoIcon, CloseIcon, HandwritingIcon } from "./icons";

export type SidebarTab = "images" | "memos";

interface Props {
  tab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  images: RefImage[];
  activeId: string | null;
  onAddFiles: (files: File[]) => void;
  onOpen: (id: string) => void;
  snippets: Snippet[];
  onPasteSnippet: (snippet: Snippet) => void;
  onDeleteSnippet: (snippet: Snippet) => void;
}

/**
 * 左側のストック用サイドバー。
 * - 画像: 参考画像。タップでポップアップ表示
 * - メモ: ストックした手書きメモ。タップでキャンバスに貼り付け
 */
export function RefSidebar(props: Props) {
  const { tab, images, activeId, onAddFiles, onOpen, snippets } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = [...e.dataTransfer.files];
    if (files.length > 0) onAddFiles(files);
  };

  return (
    <aside
      className={`ref-sidebar ${dragOver ? "drag-over" : ""}`}
      aria-label="ストック"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
      <div className="sidebar-tabs" role="tablist" aria-label="ストックの種類">
        <button
          role="tab"
          aria-selected={tab === "images"}
          className={tab === "images" ? "active" : ""}
          onClick={() => props.onTabChange("images")}
        >
          画像
        </button>
        <button
          role="tab"
          aria-selected={tab === "memos"}
          className={tab === "memos" ? "active" : ""}
          onClick={() => props.onTabChange("memos")}
        >
          メモ
        </button>
      </div>

      {tab === "images" && (
        <>
          <header className="ref-header">
            <span className="title-small">参考画像</span>
            <button className="icon-btn" onClick={() => inputRef.current?.click()} aria-label="参考画像を追加">
              <AddPhotoIcon />
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                if (files.length > 0) onAddFiles(files);
              }}
            />
          </header>
          <div className="ref-list">
            {images.length === 0 ? (
              <button className="ref-empty" onClick={() => inputRef.current?.click()}>
                <AddPhotoIcon />
                <span>画像を追加</span>
                <span className="label-medium muted">写真やスクリーンショットを置いておけます</span>
              </button>
            ) : (
              images.map((img) => (
                <button
                  key={img.id}
                  className={`ref-item ${img.id === activeId ? "active" : ""}`}
                  onClick={() => onOpen(img.id)}
                  aria-label={`${img.name} を表示`}
                >
                  <img src={img.thumbUrl} alt="" draggable={false} style={{ aspectRatio: `${img.width} / ${img.height}` }} />
                </button>
              ))
            )}
          </div>
        </>
      )}

      {tab === "memos" && (
        <>
          <header className="ref-header">
            <span className="title-small">手書きメモ</span>
          </header>
          <div className="ref-list">
            {snippets.length === 0 ? (
              <div className="ref-empty static">
                <HandwritingIcon />
                <span>メモはまだありません</span>
                <span className="label-medium muted">投げ縄で囲んで「ストック」を押すと、ここに置いておけます</span>
              </div>
            ) : (
              snippets.map((sn) => (
                <div key={sn.id} className="memo-item">
                  <button
                    className="ref-item"
                    onClick={() => props.onPasteSnippet(sn)}
                    aria-label={`${sn.name} をキャンバスに貼り付け`}
                    title="タップでキャンバスに貼り付け"
                  >
                    <SnippetThumb snippet={sn} />
                  </button>
                  <button
                    className="memo-delete"
                    onClick={() => props.onDeleteSnippet(sn)}
                    aria-label={`${sn.name} を削除`}
                  >
                    <CloseIcon />
                  </button>
                </div>
              ))
            )}
            {snippets.length > 0 && <p className="label-medium muted memo-hint">タップで貼り付け</p>}
          </div>
        </>
      )}
    </aside>
  );
}

const THUMB_W = 128;
const THUMB_MAX_H = 150;
const THUMB_MIN_H = 44;
const THUMB_PAD = 8;

/** ストックしたメモのサムネイル（ストロークをその場で縮小して描く） */
function SnippetThumb({ snippet }: { snippet: Snippet }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const inner = THUMB_W - THUMB_PAD * 2;
  const scale = Math.min(inner / Math.max(1, snippet.width), (THUMB_MAX_H - THUMB_PAD * 2) / Math.max(1, snippet.height), 1.5);
  const h = Math.max(THUMB_MIN_H, Math.min(THUMB_MAX_H, snippet.height * scale + THUMB_PAD * 2));

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(THUMB_W * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const ox = (THUMB_W - snippet.width * scale) / 2;
    const oy = (h - snippet.height * scale) / 2;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    for (const s of snippet.strokes) drawStroke(ctx, s);
  }, [snippet, scale, h]);

  return <canvas ref={ref} className="memo-thumb" style={{ width: THUMB_W, height: h }} />;
}
