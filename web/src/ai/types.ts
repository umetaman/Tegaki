export type ProviderId = "anthropic" | "gemini" | "openai";
export const PROVIDERS: ProviderId[] = ["anthropic", "gemini", "openai"];

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  anthropic: "Claude",
  gemini: "Gemini",
  openai: "OpenAI 互換",
};

export type Effort = "low" | "medium" | "high";

/** 生成 AI の設定（秘密ではないので localStorage に置く。API キーは keyStore で別管理） */
export interface AiConfig {
  provider: ProviderId;
  models: Record<ProviderId, string>;
  /** Claude の考える深さ */
  effort: Effort;
  /** OpenAI 互換 API の接続先 */
  openaiBaseUrl: string;
}

export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";

export const DEFAULT_AI_CONFIG: AiConfig = {
  provider: "anthropic",
  models: { anthropic: "claude-sonnet-5-5", gemini: "", openai: "" },
  effort: "medium",
  openaiBaseUrl: DEFAULT_OPENAI_BASE_URL,
};

export interface GenerateInput {
  system: string;
  userText: string;
  /** base64（data URL の接頭辞なし） */
  image: string;
  mediaType: "image/png" | "image/jpeg" | "image/webp";
  signal: AbortSignal;
}

export interface GenerateResult {
  text: string;
  model: string;
  truncated: boolean;
}

export const MAX_OUTPUT_TOKENS = 16000;
