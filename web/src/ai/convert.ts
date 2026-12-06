import type { SymbolRule } from "../state/symbolRules";
import { AiError } from "./errors";
import { getKey } from "./keyStore";
import { buildSystemPrompt, findTemplate } from "./prompts";
import { configError, generate, providerLabel, requiresKey } from "./providers";
import type { AiConfig, GenerateInput } from "./types";

const TIMEOUT_MS = 90_000;
const USER_TEXT = "この手書きメモを、出力テンプレートに沿って Markdown に清書してください。";
const DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;

export interface ConvertResult {
  markdown: string;
  provider: string;
  model: string;
  truncated: boolean;
}

/** モデルが ```markdown で囲んで返した場合に外す */
function stripCodeFence(text: string): string {
  const m = /^\s*```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/.exec(text);
  return (m ? m[1] : text).trim();
}

/** 手書きの画像を Markdown に変換する（ブラウザから生成 AI の API を直接呼ぶ） */
export async function convertImage(
  req: { image: string; template: string; symbolRules: SymbolRule[]; instructions?: string },
  config: AiConfig,
  signal: AbortSignal,
): Promise<ConvertResult> {
  const label = providerLabel(config);
  const cfgError = configError(config);
  if (cfgError) throw new AiError("config", cfgError);

  const apiKey = await getKey(config.provider);
  if (!apiKey && requiresKey(config)) {
    throw new AiError("no_key", `${label} の API キーが設定されていません。「生成 AI の設定」で入力してください。`);
  }

  const m = DATA_URL.exec(req.image);
  if (!m) throw new AiError("config", "画像の形式が正しくありません。");
  const template = findTemplate(req.template);
  if (!template) throw new AiError("config", `テンプレート「${req.template}」が見つかりません。`);

  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const result = await generate(config, apiKey, {
      system: buildSystemPrompt(template.body, req.symbolRules, req.instructions),
      userText: USER_TEXT,
      image: m[2],
      mediaType: m[1] as GenerateInput["mediaType"],
      signal: AbortSignal.any([signal, timeout]),
    });
    return { markdown: stripCodeFence(result.text), provider: label, model: result.model, truncated: result.truncated };
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (timeout.aborted) {
      throw new AiError("timeout", `応答に時間がかかりすぎたため中断しました（${TIMEOUT_MS / 1000} 秒）。もう一度お試しください。`);
    }
    throw e;
  }
}
