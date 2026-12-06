import { AnthropicProvider } from "./anthropic.js";
import { GeminiProvider } from "./gemini.js";
import { OpenAICompatibleProvider } from "./openai.js";
import type { Provider } from "./types.js";

export type ProviderId = "anthropic" | "gemini" | "openai";

const factories: Record<ProviderId, () => Provider> = {
  anthropic: () => new AnthropicProvider(),
  gemini: () => new GeminiProvider(),
  openai: () => new OpenAICompatibleProvider(),
};

let cached: Provider | null = null;

/** .env の AI_PROVIDER で使う生成 AI を選ぶ（既定: anthropic） */
export function getProvider(): Provider {
  if (cached) return cached;
  const id = (process.env.AI_PROVIDER || "anthropic").toLowerCase();
  if (!(id in factories)) {
    throw new Error(`AI_PROVIDER「${id}」には対応していません（anthropic / gemini / openai）`);
  }
  cached = factories[id as ProviderId]();
  return cached;
}
