import { useState } from "react";
import { Dialog } from "./Dialog";

export const MAX_INSTRUCTIONS = 4000;

/** 変換のときにプロンプトへ書き足す「追加の指示」を編集する */
export function InstructionsDialog({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  return (
    <Dialog
      title="追加の指示"
      onClose={onCancel}
      footer={
        <>
          <button className="btn btn-text" onClick={() => setText("")} disabled={!text}>
            空にする
          </button>
          <div className="spacer" />
          <button className="btn btn-text" onClick={onCancel}>
            キャンセル
          </button>
          <button className="btn btn-text" onClick={() => onSave(text.trim())}>
            保存
          </button>
        </>
      }
    >
      <p className="setting-help">
        変換のたびに、生成 AI への指示（プロンプト）の最後に書き足します。テンプレートの指示と食い違う場合は、こちらが優先されます。すべてのプロジェクトで使われます。
      </p>
      <textarea
        className="text-input instructions-input"
        value={text}
        maxLength={MAX_INSTRUCTIONS}
        onChange={(e) => setText(e.target.value)}
        placeholder={"例:\n・出力は英語にしてください\n・専門用語には（）で短い説明を付けてください\n・このメモは家計簿アプリの仕様です"}
        aria-label="追加の指示"
        autoFocus
      />
      <p className="label-medium muted instructions-count">
        {text.length} / {MAX_INSTRUCTIONS}
      </p>
    </Dialog>
  );
}
