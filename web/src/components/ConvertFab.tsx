import { useState } from "react";
import type { TemplateInfo } from "../ai/prompts";
import { CheckIcon, ExpandIcon, InstructionsIcon, SparkleIcon } from "./icons";

interface Props {
  templates: TemplateInfo[];
  templateId: string;
  disabled: boolean;
  busy: boolean;
  onSelectTemplate: (id: string) => void;
  onConvert: () => void;
  /** 追加の指示が書かれているか */
  hasInstructions: boolean;
  onEditInstructions: () => void;
}

/** 右下のテンプレート選択チップ + 変換 FAB */
export function ConvertFab({ templates, templateId, disabled, busy, onSelectTemplate, onConvert, hasInstructions, onEditInstructions }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const current = templates.find((t) => t.id === templateId);
  return (
    <div className="convert-cluster">
      {menuOpen && (
        <>
          <div className="menu-scrim" onPointerDown={() => setMenuOpen(false)} />
          <div className="menu" role="menu">
            {templates.map((t) => (
              <button
                key={t.id}
                role="menuitemradio"
                aria-checked={t.id === templateId}
                className="menu-item"
                onClick={() => {
                  onSelectTemplate(t.id);
                  setMenuOpen(false);
                }}
              >
                <span className="menu-check">{t.id === templateId && <CheckIcon />}</span>
                {t.name}
              </button>
            ))}
            {templates.length === 0 && <div className="menu-item muted">テンプレートを読み込めません</div>}
            <div className="menu-divider" />
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMenuOpen(false);
                onEditInstructions();
              }}
            >
              <span className="menu-check">
                <InstructionsIcon />
              </span>
              追加の指示…{hasInstructions && <span className="menu-badge">設定中</span>}
            </button>
          </div>
        </>
      )}
      <button className="chip chip-assist elevated" onClick={() => setMenuOpen((v) => !v)} aria-haspopup="menu">
        {current?.name ?? "テンプレート"}
        {hasInstructions && <span className="instr-dot" aria-label="追加の指示あり" />}
        <ExpandIcon />
      </button>
      <button className="fab fab-extended" onClick={onConvert} disabled={disabled || busy}>
        {busy ? <span className="progress-circular small" /> : <SparkleIcon />}
        {busy ? "変換中…" : "変換"}
      </button>
    </div>
  );
}
