import type { Context } from "hono";
import { cancelledError, ConvertError, timeoutError } from "./errors.js";
import { buildSystemPrompt, loadTemplate, type SymbolRule } from "./prompts.js";
import { getProvider } from "./providers/index.js";
import type { ProviderInput } from "./providers/types.js";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 60_000;
const USER_TEXT = "この手書きメモを、出力テンプレートに沿って Markdown に清書してください。";

interface ConvertRequest {
  image: string;
  mediaType: ProviderInput["mediaType"];
  template: string;
  symbolRules: SymbolRule[];
}

const DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;

function parseRequest(body: unknown): ConvertRequest {
  if (typeof body !== "object" || body === null) {
    throw new ConvertError(400, "invalid_request", "リクエストの形式が正しくありません。");
  }
  const b = body as Record<string, unknown>;
  const m = typeof b.image === "string" ? DATA_URL.exec(b.image) : null;
  if (!m) {
    throw new ConvertError(400, "invalid_request", "画像がないか、形式が正しくありません（PNG / JPEG / WebP の data URL）。");
  }
  if (Math.floor((m[2].length * 3) / 4) > MAX_IMAGE_BYTES) {
    throw new ConvertError(413, "payload_too_large", "画像が大きすぎます（上限 5MB）。");
  }
  if (typeof b.template !== "string" || !b.template) {
    throw new ConvertError(400, "invalid_request", "テンプレートが指定されていません。");
  }
  const rules: SymbolRule[] = [];
  if (b.symbolRules !== undefined) {
    if (!Array.isArray(b.symbolRules) || b.symbolRules.length > 50) {
      throw new ConvertError(400, "invalid_request", "記号ルールの形式が正しくありません。");
    }
    for (const r of b.symbolRules as unknown[]) {
      const { symbol, meaning } = (r ?? {}) as Partial<SymbolRule>;
      if (typeof symbol !== "string" || typeof meaning !== "string" || symbol.length > 20 || meaning.length > 200) {
        throw new ConvertError(400, "invalid_request", "記号ルールの形式が正しくありません。");
      }
      if (symbol.trim() && meaning.trim()) rules.push({ symbol: symbol.trim(), meaning: meaning.trim() });
    }
  }
  return { image: m[2], mediaType: m[1] as ConvertRequest["mediaType"], template: b.template, symbolRules: rules };
}

/** モデルが ```markdown で囲んで返した場合に外す */
function stripCodeFence(text: string): string {
  const m = /^\s*```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/.exec(text);
  return (m ? m[1] : text).trim();
}

async function convert(req: ConvertRequest, clientSignal: AbortSignal) {
  const provider = getProvider();
  const configError = provider.configError();
  if (configError) throw new ConvertError(500, "upstream_error", configError);

  const template = await loadTemplate(req.template);
  if (!template) throw new ConvertError(400, "invalid_request", `テンプレート「${req.template}」が見つかりません。`);
  const system = await buildSystemPrompt(template.body, req.symbolRules);

  const timeoutSignal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const result = await provider.generate({
      system,
      userText: USER_TEXT,
      image: req.image,
      mediaType: req.mediaType,
      signal: AbortSignal.any([clientSignal, timeoutSignal]),
    });
    return {
      markdown: stripCodeFence(result.text),
      provider: provider.label,
      model: result.model,
      truncated: result.truncated,
      usage: result.usage,
    };
  } catch (e) {
    if (e instanceof ConvertError) throw e;
    if (timeoutSignal.aborted) throw timeoutError();
    if (clientSignal.aborted) throw cancelledError();
    if (e instanceof Error && e.name === "APIConnectionTimeoutError") throw timeoutError();
    throw new ConvertError(502, "upstream_error", `${provider.label} に接続できませんでした。`);
  }
}

export async function handleConvert(c: Context) {
  try {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      throw new ConvertError(400, "invalid_request", "JSON として読み取れませんでした。");
    }
    return c.json(await convert(parseRequest(body), c.req.raw.signal));
  } catch (e) {
    const err =
      e instanceof ConvertError
        ? e
        : new ConvertError(500, "upstream_error", e instanceof Error ? e.message : "サーバー内部でエラーが発生しました。");
    // 画像やリクエスト本文はログに出さない
    if (err.status >= 500) console.error(`[convert] ${err.status} ${err.code}: ${err.message}`);
    return c.json({ error: { code: err.code, message: err.message } }, err.status);
  }
}
