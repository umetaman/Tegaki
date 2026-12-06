export interface ProviderInput {
  system: string;
  userText: string;
  /** base64（data URL の接頭辞なし） */
  image: string;
  mediaType: "image/png" | "image/jpeg" | "image/webp";
  /** クライアントのキャンセルとタイムアウトを合成したもの */
  signal: AbortSignal;
}

export interface ProviderResult {
  text: string;
  model: string;
  truncated: boolean;
  usage: { inputTokens: number; outputTokens: number };
}

export interface Provider {
  /** UI・エラーメッセージ用の表示名 */
  readonly label: string;
  readonly model: string;
  /** 設定不足なら日本語のエラーメッセージ、問題なければ null */
  configError(): string | null;
  generate(input: ProviderInput): Promise<ProviderResult>;
}

export const MAX_OUTPUT_TOKENS = 16000;
