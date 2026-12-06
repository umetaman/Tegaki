import { useEffect, useRef } from "react";
import { drawStroke } from "../canvas/render";
import { PAGE_HEIGHT, PAGE_WIDTH, type Page } from "../canvas/types";
import { Dialog } from "./Dialog";
import { PlusIcon } from "./icons";

const THUMB_W = 150;
const THUMB_H = Math.round((THUMB_W * PAGE_HEIGHT) / PAGE_WIDTH);

function Thumbnail({ page }: { page: Page }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const dpr = window.devicePixelRatio || 1;
    c.width = THUMB_W * dpr;
    c.height = THUMB_H * dpr;
    const ctx = c.getContext("2d")!;
    const scale = (THUMB_W / PAGE_WIDTH) * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    for (const s of page.strokes) drawStroke(ctx, s);
  }, [page.strokes]);
  return <canvas ref={ref} className="thumb" style={{ width: THUMB_W, height: THUMB_H }} />;
}

interface Props {
  pages: Page[];
  currentId: string;
  onSelect: (id: string) => void;
  onNewPage: () => void;
  onClose: () => void;
}

export function PageListDialog({ pages, currentId, onSelect, onNewPage, onClose }: Props) {
  return (
    <Dialog
      title="ページ一覧"
      onClose={onClose}
      footer={<button className="btn btn-text" onClick={onClose}>閉じる</button>}
    >
      <div className="page-grid">
        {pages.map((p, i) => (
          <button
            key={p.id}
            className={`page-item ${p.id === currentId ? "active" : ""}`}
            onClick={() => onSelect(p.id)}
          >
            <Thumbnail page={p} />
            <span>ページ {i + 1}</span>
          </button>
        ))}
        <button className="page-item new" onClick={onNewPage}>
          <span className="page-new-box" style={{ width: THUMB_W, height: THUMB_H }}>
            <PlusIcon />
          </span>
          <span>新しいページ</span>
        </button>
      </div>
    </Dialog>
  );
}
