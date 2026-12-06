export interface SymbolRule {
  symbol: string;
  meaning: string;
}

/** 記号ルールの初期値（Phase 3 で設定画面から編集・保存できるようにする） */
export const DEFAULT_SYMBOL_RULES: SymbolRule[] = [
  { symbol: "□", meaning: "要件・やること" },
  { symbol: "？", meaning: "未決事項・要確認" },
  { symbol: "★", meaning: "優先度が高い" },
  { symbol: "→", meaning: "依存関係・流れ" },
  { symbol: "× または取り消し線", meaning: "却下・不要（出力に含めない）" },
];
