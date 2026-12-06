import { upstreamStatusError } from "../errors.js";
import { MAX_OUTPUT_TOKENS, type Provider, type ProviderInput, type ProviderResult } from "./types.js";

interface ChatCompletionResponse {
  model?: string;
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string };
}

/**
 * OpenAI 互換の Chat Completions API（fetch で直接呼ぶ。追加の依存なし）。
 * OPENAI_BASE_URL を変えれば、OpenAI 以外の互換サービスや、
 * Ollama / LM Studio などのローカル LLM（画像入力対応モデル）も使える。
 */
export class OpenAICompatibleProvider implements Provider {
  readonly baseUrl = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  readonly model = process.env.OPENAI_MODEL ?? "";
  readonly label = this.baseUrl.includes("api.openai.com") ? "OpenAI" : "OpenAI 互換 API";

  configError() {
    if (!this.model) return "サーバーに OPENAI_MODEL（使うモデル名）が設定されていません（.env を確認してください）。";
    // ローカル LLM はキー不要のことが多いので、公式 API のときだけ必須にする
    if (this.baseUrl.includes("api.openai.com") && !process.env.OPENAI_API_KEY) {
      return "サーバーに OPENAI_API_KEY が設定されていません（.env を確認してください）。";
    }
    return null;
  }

  async generate(input: ProviderInput): Promise<ProviderResult> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (process.env.OPENAI_API_KEY) headers.Authorization = `Bearer ${process.env.OPENAI_API_KEY}`;
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: this.model,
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
    const body = (await res.json().catch(() => ({}))) as ChatCompletionResponse;
    if (!res.ok) throw upstreamStatusError(this.label, res.status, body.error?.message);

    const choice = body.choices?.[0];
    return {
      text: choice?.message?.content ?? "",
      model: body.model ?? this.model,
      truncated: choice?.finish_reason === "length",
      usage: {
        inputTokens: body.usage?.prompt_tokens ?? 0,
        outputTokens: body.usage?.completion_tokens ?? 0,
      },
    };
  }
}
