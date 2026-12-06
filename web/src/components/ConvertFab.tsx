import { useState } from "react";
import type { TemplateInfo } from "../ai/prompts";
import { CheckIcon, ExpandIcon, SparkleIcon } from "./icons";

interface Props {
  templates: TemplateInfo[];
  templateId: string;
  disabled: boolean;
  busy: boolean;
  onSelectTemplate: (id: string) => void;
  onConvert: () => void;
}

/** 右下のテンプレート選択チップ + 変換 FAB */
export function ConvertFab({ templates, templateId, disabled, busy, onSelectTemplate, onConvert }: Props) {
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
          </div>
        </>
      )}
      <button className="chip chip-assist elevated" onClick={() => setMenuOpen((v) => !v)} aria-haspopup="menu">
        {current?.name ?? "テンプレート"}
        <ExpandIcon />
      </button>
      <button className="fab fab-extended" onClick={onConvert} disabled={disabled || busy}>
        {busy ? <span className="progress-circular small" /> : <SparkleIcon />}
        {busy ? "変換中…" : "変換"}
      </button>
    </div>
  );
}
