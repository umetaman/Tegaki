import { useCallback, useState } from "react";
import type { CustomPrompt } from "../ai/prompts";
import { DEFAULT_AI_CONFIG, type AiConfig } from "../ai/types";
import type { SidebarTab } from "../components/RefSidebar";
import type { Background, GridSize, MarkerColor, PenColor, PenSize, PenType, PressureCurve, Smoothing, Tool } from "../canvas/types";

export interface Settings {
  fingerDraws: boolean;
  fingerErase: boolean;
  background: Background;
  gridSize: GridSize;
  tool: Tool;
  color: PenColor;
  markerColor: MarkerColor;
  size: PenSize;
  penType: PenType;
  pressureCurve: PressureCurve;
  smoothing: Smoothing;
  refSidebarOpen: boolean;
  sidebarTab: SidebarTab;
  templateId: string;
  /** 変換のときにプロンプトへ書き足す「追加の指示」 */
  customInstructions: string;
  /** ユーザーが作った変換用のプロンプト（テンプレートとして選べる） */
  customPrompts: CustomPrompt[];
  /** 生成 AI の設定（API キーは含めない。キーは ai/keyStore.ts で暗号化して別管理） */
  ai: AiConfig;
}

export const SETTINGS_KEY = "tegaki.settings.v1";
const KEY = SETTINGS_KEY;

const DEFAULTS: Settings = {
  fingerDraws: false,
  fingerErase: true,
  background: "plain",
  gridSize: "m",
  tool: "pen",
  color: "black",
  markerColor: "yellow",
  size: "thin",
  penType: "pressure",
  pressureCurve: "normal",
  smoothing: "low",
  refSidebarOpen: false,
  sidebarTab: "images",
  templateId: "spec",
  customInstructions: "",
  customPrompts: [],
  ai: DEFAULT_AI_CONFIG,
};

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const saved = JSON.parse(raw) as Partial<Settings>;
    const ai = { ...DEFAULT_AI_CONFIG, ...saved.ai, models: { ...DEFAULT_AI_CONFIG.models, ...saved.ai?.models } };
    return { ...DEFAULTS, ...saved, ai };
  } catch {
    return DEFAULTS;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(load);
  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // 保存できなくても動作は続ける
      }
      return next;
    });
  }, []);
  /** 設定を初期状態に戻す（生成 AI の設定も含む。API キーは別管理なので残る） */
  const reset = useCallback(() => {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // 消せなくても画面上は初期状態にする
    }
    setSettings(DEFAULTS);
  }, []);
  return [settings, update, reset] as const;
}
