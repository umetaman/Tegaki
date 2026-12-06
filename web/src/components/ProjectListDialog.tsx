import { useEffect, useRef, useState } from "react";
import { drawStroke, strokeBounds } from "../canvas/render";
import type { Stroke } from "../canvas/types";
import type { Project } from "../state/projects";
import { Dialog } from "./Dialog";
import { DeleteIcon, EditIcon, PlusIcon } from "./icons";

const THUMB_W = 160;
const THUMB_H = 120;

/** キャンバスに書かれている範囲全体が収まるように縮小したサムネイル */
function Thumbnail({ strokes }: { strokes: Stroke[] }) {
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
    if (strokes.length === 0) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of strokes) {
      const b = strokeBounds(s);
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    const pad = 10;
    const scale = Math.min((THUMB_W - pad * 2) / (maxX - minX), (THUMB_H - pad * 2) / (maxY - minY), 0.5) * dpr;
    const ox = (THUMB_W * dpr - (maxX - minX) * scale) / 2;
    const oy = (THUMB_H * dpr - (maxY - minY) * scale) / 2;
    ctx.setTransform(scale, 0, 0, scale, ox - minX * scale, oy - minY * scale);
    for (const s of strokes) drawStroke(ctx, s);
  }, [strokes]);
  return <canvas ref={ref} className="thumb" style={{ width: THUMB_W, height: THUMB_H }} />;
}

function formatDate(t: number) {
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface Props {
  projects: Project[];
  currentId: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onRename: (project: Project) => void;
  onDelete: (project: Project) => void;
  onClose: () => void;
}

/** プロジェクトの一覧（新しく更新した順）。開く・作る・名前の変更・削除ができる */
export function ProjectListDialog({ projects, currentId, onSelect, onCreate, onRename, onDelete, onClose }: Props) {
  return (
    <Dialog title="プロジェクト" onClose={onClose} footer={<button className="btn btn-text" onClick={onClose}>閉じる</button>}>
      <div className="project-grid">
        <button className="project-new" onClick={onCreate}>
          <span className="project-new-box" style={{ width: THUMB_W, height: THUMB_H }}>
            <PlusIcon />
          </span>
          <span>新しいプロジェクト</span>
        </button>
        {[...projects]
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .map((p) => (
            <div key={p.id} className={`project-card ${p.id === currentId ? "active" : ""}`}>
              <button className="project-open" onClick={() => onSelect(p.id)} aria-label={`${p.name} を開く`}>
                <Thumbnail strokes={p.strokes} />
                <span className="project-name">{p.name}</span>
                <span className="project-meta">
                  {p.id === currentId ? "開いています" : `更新 ${formatDate(p.updatedAt)}`}
                </span>
              </button>
              <div className="project-actions">
                <button className="icon-btn" onClick={() => onRename(p)} aria-label={`${p.name} の名前を変更`}>
                  <EditIcon />
                </button>
                <button className="icon-btn danger" onClick={() => onDelete(p)} aria-label={`${p.name} を削除`}>
                  <DeleteIcon />
                </button>
              </div>
            </div>
          ))}
      </div>
    </Dialog>
  );
}

/** プロジェクトの名前を変えるダイアログ */
export function RenameDialog({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial);
  const valid = name.trim().length > 0;
  return (
    <Dialog
      title="名前を変更"
      onClose={onCancel}
      footer={
        <>
          <button className="btn btn-text" onClick={onCancel}>
            キャンセル
          </button>
          <button className="btn btn-text" onClick={() => valid && onSave(name)} disabled={!valid}>
            保存
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSave(name);
        }}
      >
        <input
          className="text-input"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          aria-label="プロジェクト名"
          autoFocus
          onFocus={(e) => e.target.select()}
        />
      </form>
    </Dialog>
  );
}
