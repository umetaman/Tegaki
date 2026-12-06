import { useEffect, useRef } from "react";
import { drawStroke, strokeBounds } from "../canvas/render";
import type { Page } from "../canvas/types";
import { Dialog } from "./Dialog";
import { PlusIcon } from "./icons";

const THUMB_W = 150;
const THUMB_H = 200;

function Thumbnail({ page }: { page: Page }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const dpr = window.devicePixelRatio || 1;
    c.width = THUMB_W * dpr;
    c.height = THUMB_H * dpr;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    if (page.strokes.length === 0) return;
    // 無制限キャンバスなので、書かれている範囲全体が収まるように縮小する
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of page.strokes) {
      const b = strokeBounds(s);
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    const pad = 12;
    const scale = Math.min((THUMB_W - pad * 2) / (maxX - minX), (THUMB_H - pad * 2) / (maxY - minY), 0.5) * dpr;
    const ox = (THUMB_W * dpr - (maxX - minX) * scale) / 2;
    const oy = (THUMB_H * dpr - (maxY - minY) * scale) / 2;
    ctx.setTransform(scale, 0, 0, scale, ox - minX * scale, oy - minY * scale);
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
