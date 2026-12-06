import { COLOR_VALUES, type PenColor, type PenSize, type Tool } from "../canvas/types";
import { ArticleIcon, EraserIcon, PagesIcon, RedoIcon, SettingsIcon, TrashIcon, UndoIcon } from "./icons";

interface Props {
  tool: Tool;
  color: PenColor;
  size: PenSize;
  canUndo: boolean;
  canRedo: boolean;
  pageLabel: string;
  hasResult: boolean;
  resultOpen: boolean;
  onSelectPen: (color: PenColor) => void;
  onSelectSize: (size: PenSize) => void;
  onSelectEraser: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onOpenPages: () => void;
  onOpenSettings: () => void;
  onToggleResult: () => void;
}

const COLORS: { id: PenColor; label: string }[] = [
  { id: "black", label: "黒" },
  { id: "red", label: "赤" },
  { id: "blue", label: "青" },
];

export function Toolbar(props: Props) {
  const { tool, color, size } = props;
  return (
    <div className="toolbar" role="toolbar" aria-label="ツール">
      <div className="toolbar-group">
        {COLORS.map((c) => (
          <button
            key={c.id}
            className={`tool-btn color-btn ${tool === "pen" && color === c.id ? "active" : ""}`}
            onClick={() => props.onSelectPen(c.id)}
            aria-label={`ペン（${c.label}）`}
            aria-pressed={tool === "pen" && color === c.id}
          >
            <span className="color-dot" style={{ background: COLOR_VALUES[c.id] }} />
          </button>
        ))}
      </div>
      <div className="toolbar-group">
        <button
          className={`tool-btn ${size === "thin" ? "active" : ""}`}
          onClick={() => props.onSelectSize("thin")}
          aria-label="細い線"
          aria-pressed={size === "thin"}
        >
          <span className="size-line" style={{ height: 2 }} />
        </button>
        <button
          className={`tool-btn ${size === "thick" ? "active" : ""}`}
          onClick={() => props.onSelectSize("thick")}
          aria-label="太い線"
          aria-pressed={size === "thick"}
        >
          <span className="size-line" style={{ height: 5 }} />
        </button>
        <button
          className={`tool-btn ${tool === "eraser" ? "active" : ""}`}
          onClick={props.onSelectEraser}
          aria-label="消しゴム"
          aria-pressed={tool === "eraser"}
        >
          <EraserIcon />
        </button>
      </div>
      <div className="toolbar-group">
        <button className="tool-btn" onClick={props.onUndo} disabled={!props.canUndo} aria-label="元に戻す">
          <UndoIcon />
        </button>
        <button className="tool-btn" onClick={props.onRedo} disabled={!props.canRedo} aria-label="やり直す">
          <RedoIcon />
        </button>
        <button className="tool-btn" onClick={props.onClear} aria-label="全消去">
          <TrashIcon />
        </button>
      </div>
      <div className="toolbar-spacer" />
      <div className="toolbar-group">
        {props.hasResult && (
          <button
            className={`tool-btn ${props.resultOpen ? "active" : ""}`}
            onClick={props.onToggleResult}
            aria-label="変換結果"
            aria-pressed={props.resultOpen}
          >
            <ArticleIcon />
          </button>
        )}
        <button className="tool-btn wide" onClick={props.onOpenPages} aria-label="ページ一覧">
          <PagesIcon />
          <span className="tool-label">{props.pageLabel}</span>
        </button>
        <button className="tool-btn" onClick={props.onOpenSettings} aria-label="設定">
          <SettingsIcon />
        </button>
      </div>
    </div>
  );
}
