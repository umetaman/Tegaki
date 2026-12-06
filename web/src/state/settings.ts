import { useCallback, useState } from "react";
import { DEFAULT_AI_CONFIG, type AiConfig } from "../ai/types";
import type { Background, GridSize, MarkerColor, PenColor, PenSize, PenType, PressureCurve, Smoothing, Tool } from "../canvas/types";

export interface Settings {
  fingerDraws: boolean;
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
  templateId: string;
  /** 生成 AI の設定（API キーは含めない。キーは ai/keyStore.ts で暗号化して別管理） */
  ai: AiConfig;
}

const KEY = "tegaki.settings.v1";

const DEFAULTS: Settings = {
  fingerDraws: false,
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
  templateId: "spec",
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
  return [settings, update] as const;
}
