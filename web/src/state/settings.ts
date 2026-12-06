import { useCallback, useState } from "react";
import type { Background, PenColor, PenSize, PenType, PressureCurve, Smoothing, Tool } from "../canvas/types";

export interface Settings {
  fingerDraws: boolean;
  background: Background;
  tool: Tool;
  color: PenColor;
  size: PenSize;
  penType: PenType;
  pressureCurve: PressureCurve;
  smoothing: Smoothing;
  refSidebarOpen: boolean;
  templateId: string;
}

const KEY = "tegaki.settings.v1";

const DEFAULTS: Settings = {
  fingerDraws: false,
  background: "plain",
  tool: "pen",
  color: "black",
  size: "thin",
  penType: "pressure",
  pressureCurve: "normal",
  smoothing: "low",
  refSidebarOpen: false,
  templateId: "spec",
};

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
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
