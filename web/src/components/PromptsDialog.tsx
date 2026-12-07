import { useState } from "react";
import { CUSTOM_PREFIX, MAX_PROMPT_LENGTH, promptSource, type CustomPrompt, type TemplateInfo } from "../ai/prompts";
import { Dialog } from "./Dialog";
import { DuplicateIcon, EditIcon, PlusIcon } from "./icons";

const newPromptId = () => `${CUSTOM_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

type View = { kind: "list" } | { kind: "edit"; id: string | null; name: string; body: string };

interface Props {
  /** 組み込みのテンプレート（複製して編集の元にする） */
  builtins: TemplateInfo[];
  prompts: CustomPrompt[];
  /** 保存・削除したときの一覧 */
  onChange: (prompts: CustomPrompt[]) => void;
  /** 保存したプロンプトを変換に使うテンプレートにする */
  onUse: (id: string) => void;
  onClose: () => void;
}

/** 本文の最初の空でない行（一覧での説明に使う） */
function firstLine(body: string) {
  return body.split("\n").find((l) => l.trim())?.replace(/^#+\s*/, "").trim() ?? "";
}

/** 変換に使うプロンプトを自分で作る・直す。組み込みのテンプレートを複製して書き換えることもできる */
export function PromptsDialog({ builtins, prompts, onChange, onUse, onClose }: Props) {
  const [view, setView] = useState<View>({ kind: "list" });
  const [confirmDelete, setConfirmDelete] = useState(false);

  const edit = (v: Omit<Extract<View, { kind: "edit" }>, "kind">) => {
    setConfirmDelete(false);
    setView({ kind: "edit", ...v });
  };

  if (view.kind === "edit") {
    const valid = view.name.trim().length > 0 && view.body.trim().length > 0;
    const save = () => {
      if (!valid) return;
      const entry: CustomPrompt = { id: view.id ?? newPromptId(), name: view.name.trim(), body: view.body.trim() };
      onChange(view.id ? prompts.map((p) => (p.id === view.id ? entry : p)) : [...prompts, entry]);
      onUse(entry.id);
      setView({ kind: "list" });
    };
    return (
      <Dialog
        title={view.id ? "プロンプトを編集" : "新しいプロンプト"}
        // 外側を触っても閉じない（書きかけの長い文章を失わないように）
        onClose={() => {}}
        footer={
          <>
            {view.id && (
              <button
                className="btn btn-text btn-danger"
                onClick={() => {
                  if (!confirmDelete) {
                    setConfirmDelete(true);
                    return;
                  }
                  onChange(prompts.filter((p) => p.id !== view.id));
                  setView({ kind: "list" });
                }}
              >
                {confirmDelete ? "本当に削除" : "削除"}
              </button>
            )}
            <div className="spacer" />
            <button className="btn btn-text" onClick={() => setView({ kind: "list" })}>
              キャンセル
            </button>
            <button className="btn btn-text" onClick={save} disabled={!valid}>
              保存
            </button>
          </>
        }
      >
        <input
          className="text-input"
          value={view.name}
          maxLength={40}
          onChange={(e) => setView({ ...view, name: e.target.value })}
          placeholder="名前（例: 議事録）"
          aria-label="プロンプトの名前"
        />
        <textarea
          className="text-input instructions-input prompt-input"
          value={view.body}
          maxLength={MAX_PROMPT_LENGTH}
          onChange={(e) => setView({ ...view, body: e.target.value })}
          placeholder={"例:\nあなたは手書きメモを読み取るアシスタントです。\n画像のメモを議事録の形式（日時・参加者・決定事項・宿題）で Markdown にまとめてください。\n読めない文字は〔判読不能〕と書いてください。"}
          aria-label="プロンプトの本文"
        />
        <p className="label-medium muted instructions-count">
          {view.body.length} / {MAX_PROMPT_LENGTH}
        </p>
        <p className="setting-help">
          この文章が、手書きの画像と一緒に生成 AI への指示としてそのまま送られます。
          <code>{"{{customInstructions}}"}</code> と書いた所は「追加の指示」に、<code>{"{{symbolRules}}"}</code>{" "}
          は記号ルールに置き換わります（書かなければ、追加の指示は末尾に足します）。
        </p>
      </Dialog>
    );
  }

  return (
    <Dialog
      title="プロンプト"
      onClose={onClose}
      footer={
        <button className="btn btn-text" onClick={onClose}>
          閉じる
        </button>
      }
    >
      <p className="setting-help">
        生成 AI への指示を自分で書けます。作ったプロンプトは、変換ボタンの横のメニューからテンプレートとして選べます。
      </p>
      <div className="prompt-section-title title-small">自分のプロンプト</div>
      <div className="prompt-list">
        {prompts.map((p) => (
          <button key={p.id} className="prompt-row" onClick={() => edit({ id: p.id, name: p.name, body: p.body })}>
            <span className="prompt-row-text">
              <span className="prompt-row-name">{p.name}</span>
              <span className="label-medium muted prompt-row-desc">{firstLine(p.body)}</span>
            </span>
            <EditIcon />
          </button>
        ))}
        <button className="prompt-row prompt-new" onClick={() => edit({ id: null, name: "", body: "" })}>
          <PlusIcon />
          <span className="prompt-row-name">新しいプロンプト</span>
        </button>
      </div>
      <div className="prompt-section-title title-small">組み込みのテンプレートを元にする</div>
      <div className="prompt-list">
        {builtins.map((t) => (
          <button
            key={t.id}
            className="prompt-row"
            onClick={() => edit({ id: null, name: `${t.name}（自分用）`, body: promptSource(t.id) })}
            aria-label={`${t.name} を複製して編集`}
          >
            <span className="prompt-row-text">
              <span className="prompt-row-name">{t.name}</span>
              <span className="label-medium muted prompt-row-desc">複製して編集</span>
            </span>
            <DuplicateIcon />
          </button>
        ))}
      </div>
    </Dialog>
  );
}
