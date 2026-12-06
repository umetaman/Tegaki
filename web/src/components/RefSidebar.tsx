import { useRef, useState, type DragEvent } from "react";
import type { RefImage } from "../state/refImages";
import { AddPhotoIcon } from "./icons";

interface Props {
  images: RefImage[];
  activeId: string | null;
  onAddFiles: (files: File[]) => void;
  onOpen: (id: string) => void;
}

/** 参考画像をストックしておく左側のサイドバー。タップでポップアップ表示する */
export function RefSidebar({ images, activeId, onAddFiles, onOpen }: Props) {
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
      aria-label="参考画像"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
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
    </aside>
  );
}
