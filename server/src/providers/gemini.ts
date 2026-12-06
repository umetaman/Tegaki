import { ConvertError, upstreamStatusError } from "../errors.js";
import { MAX_OUTPUT_TOKENS, type Provider, type ProviderInput, type ProviderResult } from "./types.js";

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  modelVersion?: string;
  error?: { message?: string };
}

/** Google Gemini（REST API generateContent を fetch で直接呼ぶ。追加の依存なし） */
export class GeminiProvider implements Provider {
  readonly label = "Gemini";
  readonly model = process.env.GEMINI_MODEL ?? "";

  configError() {
    if (!process.env.GEMINI_API_KEY) return "サーバーに GEMINI_API_KEY が設定されていません（.env を確認してください）。";
    if (!this.model) return "サーバーに GEMINI_MODEL（使うモデル名）が設定されていません（.env を確認してください）。";
    return null;
  }

  async generate(input: ProviderInput): Promise<ProviderResult> {
    const res = await fetch(`${BASE_URL}/models/${encodeURIComponent(this.model)}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY ?? "",
      },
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
    const body = (await res.json().catch(() => ({}))) as GeminiResponse;
    if (!res.ok) throw upstreamStatusError(this.label, res.status, body.error?.message);

    if (body.promptFeedback?.blockReason) {
      throw new ConvertError(502, "upstream_error", "この内容は安全上の理由で変換できませんでした。");
    }
    const candidate = body.candidates?.[0];
    const reason = candidate?.finishReason;
    if (reason === "SAFETY" || reason === "PROHIBITED_CONTENT" || reason === "BLOCKLIST") {
      throw new ConvertError(502, "upstream_error", "この内容は安全上の理由で変換できませんでした。");
    }
    const text = (candidate?.content?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("");
    return {
      text,
      model: body.modelVersion ?? this.model,
      truncated: reason === "MAX_TOKENS",
      usage: {
        inputTokens: body.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: body.usageMetadata?.candidatesTokenCount ?? 0,
      },
    };
  }
}
