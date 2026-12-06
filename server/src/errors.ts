export type ErrorCode = "invalid_request" | "payload_too_large" | "upstream_error" | "timeout";
export type ErrorStatus = 400 | 408 | 413 | 429 | 500 | 502 | 504;

export class ConvertError extends Error {
  constructor(
    readonly status: ErrorStatus,
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export const timeoutError = () =>
  new ConvertError(504, "timeout", "応答に時間がかかりすぎたため中断しました（60 秒）。もう一度お試しください。");

export const cancelledError = () => new ConvertError(408, "upstream_error", "変換をキャンセルしました。");

/** HTTP ステータスから、どの生成 AI でも共通の日本語エラーにする */
export function upstreamStatusError(provider: string, status: number, detail?: string): ConvertError {
  if (status === 401 || status === 403) {
    return new ConvertError(500, "upstream_error", `${provider} の API キーが無効か、権限がありません。サーバーの .env を確認してください。`);
  }
  if (status === 404) {
    return new ConvertError(500, "upstream_error", `${provider} で指定されたモデルが見つかりません。.env のモデル名を確認してください。`);
  }
  if (status === 429) {
    return new ConvertError(429, "upstream_error", `${provider} の利用上限に達しました。少し待ってから再試行してください。`);
  }
  if (status === 400) {
    return new ConvertError(502, "upstream_error", `${provider} がリクエストを受け付けませんでした${detail ? `: ${detail}` : "。"}`);
  }
  return new ConvertError(502, "upstream_error", `${provider} でエラーが発生しました（${status}）。再試行してください。`);
}
