import { COLOR_VALUES, type PenColor, type PenSize, type PenType, type Tool } from "../canvas/types";
import {
  ArticleIcon,
  BallpointIcon,
  BrushPenIcon,
  EraserIcon,
  ImagesIcon,
  LassoIcon,
  PagesIcon,
  RedoIcon,
  SettingsIcon,
  TrashIcon,
  UndoIcon,
} from "./icons";

interface Props {
  tool: Tool;
  color: PenColor;
  size: PenSize;
  penType: PenType;
  canUndo: boolean;
  canRedo: boolean;
  pageLabel: string;
  hasResult: boolean;
  resultOpen: boolean;
  refSidebarOpen: boolean;
  onSelectPenType: (pen: PenType) => void;
  onSelectPen: (color: PenColor) => void;
  onSelectSize: (size: PenSize) => void;
  onSelectEraser: () => void;
  onSelectLasso: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onOpenPages: () => void;
  onOpenSettings: () => void;
  onToggleResult: () => void;
  onToggleRefSidebar: () => void;
}

const COLORS: { id: PenColor; label: string }[] = [
  { id: "black", label: "黒" },
  { id: "red", label: "赤" },
  { id: "blue", label: "青" },
];

export function Toolbar(props: Props) {
  const { tool, color, size, penType } = props;
  const penActive = tool === "pen";
  return (
    <div className="toolbar" role="toolbar" aria-label="ツール">
      <div className="toolbar-group">
        <button
          className={`tool-btn ${props.refSidebarOpen ? "active" : ""}`}
          onClick={props.onToggleRefSidebar}
          aria-label="参考画像"
          aria-pressed={props.refSidebarOpen}
        >
          <ImagesIcon />
        </button>
      </div>
      <div className="toolbar-group">
        <button
          className={`tool-btn ${penActive && penType === "ballpoint" ? "active" : ""}`}
          onClick={() => props.onSelectPenType("ballpoint")}
          aria-label="ボールペン"
          aria-pressed={penActive && penType === "ballpoint"}
        >
          <BallpointIcon />
        </button>
        <button
          className={`tool-btn ${penActive && penType === "pressure" ? "active" : ""}`}
          onClick={() => props.onSelectPenType("pressure")}
          aria-label="筆圧ペン"
          aria-pressed={penActive && penType === "pressure"}
        >
          <BrushPenIcon />
        </button>
        <button
          className={`tool-btn ${tool === "eraser" ? "active" : ""}`}
          onClick={props.onSelectEraser}
          aria-label="消しゴム"
          aria-pressed={tool === "eraser"}
        >
          <EraserIcon />
        </button>
        <button
          className={`tool-btn ${tool === "lasso" ? "active" : ""}`}
          onClick={props.onSelectLasso}
          aria-label="投げ縄選択"
          aria-pressed={tool === "lasso"}
        >
          <LassoIcon />
        </button>
      </div>
      <div className="toolbar-group">
        {COLORS.map((c) => (
          <button
            key={c.id}
            className={`tool-btn color-btn ${color === c.id ? "active" : ""}`}
            onClick={() => props.onSelectPen(c.id)}
            aria-label={`色（${c.label}）`}
            aria-pressed={color === c.id}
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
