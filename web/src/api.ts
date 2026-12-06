import type { SymbolRule } from "./state/symbolRules";

export interface TemplateInfo {
  id: string;
  name: string;
}

export interface ConvertResponse {
  markdown: string;
  provider: string;
  model: string;
  truncated?: boolean;
  usage: { inputTokens: number; outputTokens: number };
}

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function readError(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as { error?: { code?: string; message?: string } };
    if (body.error?.message) return new ApiError(body.error.code ?? "unknown", body.error.message);
  } catch {
    // JSON でない（プロキシのエラーなど）
  }
  if (res.status === 502 || res.status === 504) {
    return new ApiError("network", "API サーバーに接続できません。PC で npm run dev が動いているか確認してください。");
  }
  return new ApiError("unknown", `予期しないエラーが発生しました（HTTP ${res.status}）。`);
}

export async function fetchTemplates(): Promise<TemplateInfo[]> {
  const res = await fetch("/api/templates");
  if (!res.ok) throw await readError(res);
  return ((await res.json()) as { templates: TemplateInfo[] }).templates;
}

export async function convertImage(
  req: { image: string; template: string; symbolRules: SymbolRule[] },
  signal: AbortSignal,
): Promise<ConvertResponse> {
  let res: Response;
  try {
    res = await fetch("/api/convert", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
      signal,
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new ApiError("network", "通信できませんでした。ネットワーク接続を確認してください。");
  }
  if (!res.ok) throw await readError(res);
  return (await res.json()) as ConvertResponse;
}
