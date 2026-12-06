import { networkError, refusedError, statusError } from "./errors";
import {
  MAX_OUTPUT_TOKENS,
  PROVIDER_LABELS,
  type AiConfig,
  type GenerateInput,
  type GenerateResult,
  type ProviderId,
} from "./types";

/*
 * ブラウザから各社の API を直接呼ぶ（中継サーバーなし。追加の依存もなし）。
 * API キーは HTTP ヘッダーでだけ送り、URL・ログ・エラーメッセージには絶対に含めない。
 */

const ANTHROPIC_URL = "https://api.anthropic.com/v1";
const ANTHROPIC_VERSION = "2026-10-21";
/** サーバー側フォールバック（安全分類器による拒否時に別モデルで再実行）に対応するモデル */
const FALLBACK_CAPABLE = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta";

/** 呼び出し元のキャンセル以外の fetch 失敗（オフライン・CORS 拒否など）を分かりやすいエラーにする */
async function request(provider: string, url: string, init: RequestInit): Promise<Response> {
  try {
    // referrer を送らない（どのページから呼んだかを API 側に渡す必要はない）
    return await fetch(url, { ...init, referrerPolicy: "no-referrer", credentials: "omit" });
  } catch (e) {
    if (init.signal?.aborted) throw e;
    throw networkError(provider);
  }
}

async function readJson<T>(res: Response): Promise<T> {
  return (await res.json().catch(() => ({}))) as T;
}

function anthropicHeaders(apiKey: string, beta?: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "x-api-key": apiKey,
    "anthropic-version": ANTHROPIC_VERSION,
    // ブラウザから直接呼ぶことを明示する（Anthropic API の CORS 許可に必要）
    "anthropic-dangerous-direct-browser-access": "true",
    ...(beta ? { "anthropic-beta": beta } : {}),
  };
}

function openaiBase(config: AiConfig) {
  return (config.openaiBaseUrl.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
}

export function providerLabel(config: AiConfig): string {
  if (config.provider === "openai" && !openaiBase(config).includes("api.openai.com")) return "OpenAI 互換 API";
  if (config.provider === "openai") return "OpenAI";
  return PROVIDER_LABELS[config.provider];
}

/** API キーが必要か（ローカル LLM などの OpenAI 互換 API はキーなしで動くことがある） */
export function requiresKey(config: AiConfig): boolean {
  return config.provider !== "openai" || openaiBase(config).includes("api.openai.com");
}

/** 設定不足なら日本語のメッセージ、問題なければ null */
export function configError(config: AiConfig): string | null {
  const model = config.models[config.provider].trim();
  if (!model) return `${providerLabel(config)} のモデル名を「生成 AI の設定」で入力してください。`;
  if (config.provider === "openai") {
    try {
      const u = new URL(openaiBase(config));
      if (u.protocol !== "https:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") {
        return "接続先 URL は https:// で始まるものにしてください（http はこの端末内の localhost のみ可）。";
      }
    } catch {
      return "OpenAI 互換 API の接続先 URL が正しくありません。";
    }
  }
  return null;
}

// ---------------------------------------------------------------- Claude

async function generateAnthropic(config: AiConfig, apiKey: string, input: GenerateInput): Promise<GenerateResult> {
  const model = config.models.anthropic.trim();
  const useFallback = FALLBACK_CAPABLE.has(model);
  const res = await request("Claude", `${ANTHROPIC_URL}/messages`, {
    method: "POST",
    headers: anthropicHeaders(apiKey, useFallback ? "server-side-fallback-2026-07-01" : undefined),
    body: JSON.stringify({
      model,
      max_tokens: MAX_OUTPUT_TOKENS,
      system: input.system,
      output_config: { effort: config.effort },
      ...(useFallback ? { fallbacks: "default" } : {}),
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: input.mediaType, data: input.image } },
            { type: "text", text: input.userText },
          ],
        },
      ],
    }),
    signal: input.signal,
  });
  const body = await readJson<{
    model?: string;
    stop_reason?: string;
    content?: { type: string; text?: string }[];
    error?: { message?: string };
  }>(res);
  if (!res.ok) throw statusError("Claude", res.status, body.error?.message);
  if (body.stop_reason === "refusal") throw refusedError();
  return {
    text: (body.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join(""),
    model: body.model ?? model,
    truncated: body.stop_reason === "max_tokens",
  };
}

// ---------------------------------------------------------------- Gemini

async function generateGemini(config: AiConfig, apiKey: string, input: GenerateInput): Promise<GenerateResult> {
  const model = config.models.gemini.trim();
  const res = await request("Gemini", `${GEMINI_URL}/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    // キーは URL のクエリではなくヘッダーで送る（URL は履歴やログに残りやすいため）
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: input.system }] },
      contents: [
        {
          role: "user",
          parts: [{ inline_data: { mime_type: input.mediaType, data: input.image } }, { text: input.userText }],
        },
      ],
      generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
    }),
    signal: input.signal,
  });
  const body = await readJson<{
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
    modelVersion?: string;
    error?: { message?: string };
  }>(res);
  if (!res.ok) throw statusError("Gemini", res.status, body.error?.message);
  if (body.promptFeedback?.blockReason) throw refusedError();
  const candidate = body.candidates?.[0];
  const reason = candidate?.finishReason;
  if (reason === "SAFETY" || reason === "PROHIBITED_CONTENT" || reason === "BLOCKLIST") throw refusedError();
  return {
    text: (candidate?.content?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join(""),
    model: body.modelVersion ?? model,
    truncated: reason === "MAX_TOKENS",
  };
}

// ---------------------------------------------------------------- OpenAI 互換

async function generateOpenAI(config: AiConfig, apiKey: string | null, input: GenerateInput): Promise<GenerateResult> {
  const model = config.models.openai.trim();
  const label = providerLabel(config);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const res = await request(label, `${openaiBase(config)}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      max_tokens: MAX_OUTPUT_TOKENS,
      messages: [
        { role: "system", content: input.system },
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: `data:${input.mediaType};base64,${input.image}` } },
            { type: "text", text: input.userText },
          ],
        },
      ],
    }),
    signal: input.signal,
  });
  const body = await readJson<{
    model?: string;
    choices?: { message?: { content?: string | null }; finish_reason?: string }[];
    error?: { message?: string };
  }>(res);
  if (!res.ok) throw statusError(label, res.status, body.error?.message);
  const choice = body.choices?.[0];
  return { text: choice?.message?.content ?? "", model: body.model ?? model, truncated: choice?.finish_reason === "length" };
}

export function generate(config: AiConfig, apiKey: string | null, input: GenerateInput): Promise<GenerateResult> {
  if (config.provider === "anthropic") return generateAnthropic(config, apiKey ?? "", input);
  if (config.provider === "gemini") return generateGemini(config, apiKey ?? "", input);
  return generateOpenAI(config, apiKey, input);
}

/**
 * 接続テスト: モデル情報の取得（無料・画像やメモは送らない）で、キーとモデル名が正しいかを確かめる。
 */
export async function testConnection(config: AiConfig, apiKey: string | null, provider: ProviderId = config.provider) {
  const signal = AbortSignal.timeout(15_000);
  const cfg = { ...config, provider };
  const label = providerLabel(cfg);
  const model = cfg.models[provider].trim();
  let res: Response;
  if (provider === "anthropic") {
    res = await request(label, `${ANTHROPIC_URL}/models/${encodeURIComponent(model)}`, {
      headers: anthropicHeaders(apiKey ?? ""),
      signal,
    });
  } else if (provider === "gemini") {
    res = await request(label, `${GEMINI_URL}/models/${encodeURIComponent(model)}`, {
      headers: { "x-goog-api-key": apiKey ?? "" },
      signal,
    });
  } else {
    res = await request(label, `${openaiBase(cfg)}/models`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal,
    });
  }
  if (!res.ok) {
    const body = await readJson<{ error?: { message?: string } }>(res);
    throw statusError(label, res.status, body.error?.message);
  }
}
