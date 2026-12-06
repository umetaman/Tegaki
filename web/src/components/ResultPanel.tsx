import { useMemo, useState } from "react";
import { countIllegible, renderMarkdown } from "../markdown";
import { CloseIcon, CopyIcon, DownloadIcon, RefreshIcon, ShareIcon } from "./icons";

export type ConvertState =
  | { status: "loading"; templateName: string }
  | { status: "error"; templateName: string; message: string }
  | {
      status: "done";
      templateName: string;
      markdown: string;
      provider: string;
      model: string;
      truncated: boolean;
      convertedAt: number;
    };

interface Props {
  state: ConvertState;
  onClose: () => void;
  onCancel: () => void;
  onRetry: () => void;
  onEdit: (markdown: string) => void;
  onCopy: (markdown: string) => void;
  onDownload: (markdown: string) => void;
  /** 共有シート（AirDrop など）で送る。対応していない環境では undefined */
  onShare?: (markdown: string) => void;
}

type Tab = "preview" | "text";

export function ResultPanel({ state, onClose, onCancel, onRetry, onEdit, onCopy, onDownload, onShare }: Props) {
  const [tab, setTab] = useState<Tab>("preview");
  const markdown = state.status === "done" ? state.markdown : "";
  const html = useMemo(() => (markdown ? renderMarkdown(markdown) : ""), [markdown]);
  const illegible = useMemo(() => countIllegible(markdown), [markdown]);

  return (
    <aside className="result-panel" aria-label="変換結果">
      <div className="sheet-handle" aria-hidden="true" />
      <header className="result-header">
        <div className="result-title">
          <span className="title-large">変換結果</span>
          <span className="label-medium muted">
            {state.templateName}
            {state.status === "done" && ` · ${state.provider} (${state.model})`}
          </span>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="結果パネルを閉じる">
          <CloseIcon />
        </button>
      </header>

      {state.status === "loading" && (
        <div className="result-status">
          <div className="progress-circular" role="progressbar" aria-label="変換中" />
          <p className="body-large">変換しています…</p>
          <p className="body-medium muted">数秒〜十数秒かかります</p>
          <button className="btn btn-outlined" onClick={onCancel}>キャンセル</button>
        </div>
      )}

      {state.status === "error" && (
        <div className="result-status">
          <div className="error-card" role="alert">
            <p className="title-small">変換できませんでした</p>
            <p className="body-medium">{state.message}</p>
          </div>
          <button className="btn btn-filled" onClick={onRetry}>
            <RefreshIcon />
            再試行
          </button>
        </div>
      )}

      {state.status === "done" && (
        <>
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === "preview"} className={tab === "preview" ? "active" : ""}
              onClick={() => setTab("preview")}>
              プレビュー
            </button>
            <button role="tab" aria-selected={tab === "text"} className={tab === "text" ? "active" : ""}
              onClick={() => setTab("text")}>
              テキスト（編集）
            </button>
          </div>
          {(illegible > 0 || state.truncated) && (
            <div className="result-notices">
              {illegible > 0 && <span className="chip chip-warning">判読不能 {illegible} 箇所</span>}
              {state.truncated && <span className="chip chip-warning">出力が長すぎて途中で切れています</span>}
            </div>
          )}
          <div className="result-body">
            {tab === "preview" ? (
              <div className="markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
            ) : (
              <textarea
                className="markdown-editor"
                value={markdown}
                onChange={(e) => onEdit(e.target.value)}
                spellCheck={false}
                aria-label="Markdown テキスト"
              />
            )}
          </div>
          <footer className="result-actions">
            <button className="btn btn-text" onClick={onRetry}>
              <RefreshIcon />
              再変換
            </button>
            <div className="spacer" />
            {onShare && (
              <button className="btn btn-tonal" onClick={() => onShare(markdown)} aria-label="ほかの端末やアプリに送る">
                <ShareIcon />
                送る
              </button>
            )}
            <button className="btn btn-tonal" onClick={() => onDownload(markdown)}>
              <DownloadIcon />
              .md
            </button>
            <button className="btn btn-filled" onClick={() => onCopy(markdown)}>
              <CopyIcon />
              コピー
            </button>
          </footer>
        </>
      )}
    </aside>
  );
}
