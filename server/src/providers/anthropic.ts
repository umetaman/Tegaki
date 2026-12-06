import Anthropic from "@anthropic-ai/sdk";
import { ConvertError, upstreamStatusError } from "../errors.js";
import { MAX_OUTPUT_TOKENS, type Provider, type ProviderInput, type ProviderResult } from "./types.js";

const DEFAULT_MODEL = "claude-sonnet-5-5";
/** サーバー側フォールバック（安全分類器による拒否時に別モデルで再実行）に対応するモデル */
const FALLBACK_CAPABLE = new Set([
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
]);
const EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);

/** Claude（公式 SDK @anthropic-ai/sdk） */
export class AnthropicProvider implements Provider {
  readonly label = "Claude";
  readonly model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
  private client: Anthropic | null = null;

  configError() {
    return process.env.ANTHROPIC_API_KEY ? null : "サーバーに ANTHROPIC_API_KEY が設定されていません（.env を確認してください）。";
  }

  async generate(input: ProviderInput): Promise<ProviderResult> {
    this.client ??= new Anthropic({ maxRetries: 1 });
    const effort = process.env.ANTHROPIC_EFFORT || "medium";
    const useFallback = FALLBACK_CAPABLE.has(this.model);

    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await this.client.beta.messages.create(
        {
          model: this.model,
          max_tokens: MAX_OUTPUT_TOKENS,
          system: input.system,
          ...(EFFORTS.has(effort) ? { output_config: { effort: effort as "medium" } } : {}),
          ...(useFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
          messages: [
            {
              role: "user",
              content: [
                { type: "image", source: { type: "base64", media_type: input.mediaType, data: input.image } },
                { type: "text", text: input.userText },
              ],
            },
          ],
        },
        { signal: input.signal },
      );
    } catch (e) {
      if (e instanceof Anthropic.APIUserAbortError || input.signal.aborted) throw e;
      if (e instanceof Anthropic.APIConnectionTimeoutError) throw e;
      if (e instanceof Anthropic.APIError && typeof e.status === "number") {
        throw upstreamStatusError(this.label, e.status, e.message);
      }
      throw new ConvertError(502, "upstream_error", "Claude API に接続できませんでした。");
    }

    if (response.stop_reason === "refusal") {
      throw new ConvertError(502, "upstream_error", "この内容は安全上の理由で変換できませんでした。");
    }
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    return {
      text,
      model: response.model,
      truncated: response.stop_reason === "max_tokens",
      usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
    };
  }
}
