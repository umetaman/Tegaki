import type { HistoryEntry } from "../state/history";
import { Dialog } from "./Dialog";
import { DeleteIcon } from "./icons";

function formatDate(t: number) {
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 本文の最初の見出し（なければ最初の行）を一覧の題名にする */
function titleOf(markdown: string) {
  const heading = /^#{1,6}\s+(.+)$/m.exec(markdown)?.[1];
  const line = heading ?? markdown.split("\n").find((l) => l.trim()) ?? "";
  return line.replace(/[#*_`>]/g, "").trim().slice(0, 60) || "（空）";
}

interface Props {
  entries: HistoryEntry[];
  activeId: string | null;
  onOpen: (entry: HistoryEntry) => void;
  onDelete: (entry: HistoryEntry) => void;
  onClose: () => void;
}

/** 開いているプロジェクトの変換の履歴（新しい順）。タップで結果パネルに開く */
export function HistoryDialog({ entries, activeId, onOpen, onDelete, onClose }: Props) {
  return (
    <Dialog title="変換の履歴" onClose={onClose} footer={<button className="btn btn-text" onClick={onClose}>閉じる</button>}>
      {entries.length === 0 ? (
        <p className="body-medium muted history-empty">このプロジェクトでは、まだ変換していません。変換すると、ここに自動で残ります。</p>
      ) : (
        <ul className="history-list">
          {entries.map((e) => (
            <li key={e.id} className={`history-item ${e.id === activeId ? "active" : ""}`}>
              <button className="history-open" onClick={() => onOpen(e)} aria-label={`${formatDate(e.createdAt)} の変換結果を開く`}>
                {e.image ? <img className="history-thumb" src={e.image} alt="" draggable={false} /> : <span className="history-thumb" />}
                <span className="history-text">
                  <span className="history-title">{titleOf(e.markdown)}</span>
                  <span className="label-medium muted">
                    {formatDate(e.createdAt)} · {e.templateName} · {e.model}
                  </span>
                  {e.instructions && <span className="label-medium muted history-instr">追加の指示: {e.instructions}</span>}
                </span>
              </button>
              <button className="icon-btn danger" onClick={() => onDelete(e)} aria-label={`${formatDate(e.createdAt)} の履歴を削除`}>
                <DeleteIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
