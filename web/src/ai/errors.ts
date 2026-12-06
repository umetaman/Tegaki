export type AiErrorCode =
  | "no_key"
  | "locked"
  | "config"
  | "auth"
  | "rate_limit"
  | "refused"
  | "timeout"
  | "network"
  | "upstream";

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** HTTP ステータスから、どの生成 AI でも共通の日本語エラーにする（API キーの値は絶対に含めない） */
export function statusError(provider: string, status: number, detail?: string): AiError {
  if (status === 401 || status === 403) {
    return new AiError("auth", `${provider} の API キーが無効か、権限がありません。「生成 AI の設定」でキーを確認してください。`);
  }
  if (status === 404) {
    return new AiError("config", `${provider} で指定されたモデルが見つかりません。「生成 AI の設定」でモデル名を確認してください。`);
  }
  if (status === 429) {
    return new AiError("rate_limit", `${provider} の利用上限に達しました。少し待ってから再試行してください。`);
  }
  if (status === 400) {
    return new AiError("upstream", `${provider} がリクエストを受け付けませんでした${detail ? `: ${detail}` : "。"}`);
  }
  return new AiError("upstream", `${provider} でエラーが発生しました（${status}）。再試行してください。`);
}

export const networkError = (provider: string) =>
  new AiError(
    "network",
    `${provider} に接続できませんでした。ネットワーク接続を確認してください。` +
      "（OpenAI 互換の接続先を使っている場合は、URL と、接続先がブラウザからのアクセス（CORS）を許可しているかも確認してください）",
  );

export const refusedError = () => new AiError("refused", "この内容は安全上の理由で変換できませんでした。");
