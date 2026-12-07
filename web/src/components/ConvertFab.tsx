import { useState } from "react";
import type { TemplateInfo } from "../ai/prompts";
import { CheckIcon, CloseIcon, CropIcon, ExpandIcon, InstructionsIcon, PromptIcon, SparkleIcon } from "./icons";

/** 変換する範囲の状態: 全体 / 囲んでいる途中 / 指定済み */
export type RegionState = "none" | "selecting" | "set";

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
  onEditPrompts: () => void;
  region: RegionState;
  /** 範囲ボタン: 全体なら囲み始める、囲んでいる途中ならやめる、指定済みなら解除する */
  onRegionButton: () => void;
}

/** 右下の範囲ボタン + テンプレート選択チップ + 変換 FAB */
export function ConvertFab(props: Props) {
  const { templates, templateId, disabled, busy, onSelectTemplate, onConvert, hasInstructions, region } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const current = templates.find((t) => t.id === templateId);
  const builtins = templates.filter((t) => !t.custom);
  const custom = templates.filter((t) => t.custom);

  const item = (t: TemplateInfo) => (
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
  );

  return (
    <div className="convert-cluster">
      {menuOpen && (
        <>
          <div className="menu-scrim" onPointerDown={() => setMenuOpen(false)} />
          <div className="menu" role="menu">
            {builtins.map(item)}
            {custom.length > 0 && (
              <>
                <div className="menu-divider" />
                <div className="menu-label label-medium muted">自分のプロンプト</div>
                {custom.map(item)}
              </>
            )}
            {templates.length === 0 && <div className="menu-item muted">テンプレートを読み込めません</div>}
            <div className="menu-divider" />
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMenuOpen(false);
                props.onEditPrompts();
              }}
            >
              <span className="menu-check">
                <PromptIcon />
              </span>
              プロンプトを作る・編集…
            </button>
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMenuOpen(false);
                props.onEditInstructions();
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
      <button
        className={`chip chip-assist elevated region-chip ${region !== "none" ? "active" : ""}`}
        onClick={props.onRegionButton}
        aria-pressed={region !== "none"}
        aria-label={
          region === "none" ? "変換する範囲を指定" : region === "selecting" ? "範囲の指定をやめる" : "範囲の指定を解除（全体を変換）"
        }
      >
        {region === "set" ? <CloseIcon /> : <CropIcon />}
        {region === "none" ? "範囲" : region === "selecting" ? "囲んでください" : "範囲指定中"}
      </button>
      <button className="chip chip-assist elevated" onClick={() => setMenuOpen((v) => !v)} aria-haspopup="menu">
        {current?.name ?? "テンプレート"}
        {hasInstructions && <span className="instr-dot" aria-label="追加の指示あり" />}
        <ExpandIcon />
      </button>
      <button className="fab fab-extended" onClick={onConvert} disabled={disabled || busy || region === "selecting"}>
        {busy ? <span className="progress-circular small" /> : <SparkleIcon />}
        {busy ? "変換中…" : region === "set" ? "範囲を変換" : "変換"}
      </button>
    </div>
  );
}
