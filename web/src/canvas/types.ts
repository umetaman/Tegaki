/** ページ座標系での1点。p は筆圧（0〜1、感度カーブ適用後） */
export interface Point {
  x: number;
  y: number;
  p: number;
}

export type PenColor = "black" | "red" | "blue";
export type PenSize = "thin" | "thick";
/**
 * ballpoint: ボールペン（太さがほぼ一定、筆圧はわずかに反映）
 * pressure:  筆圧ペン（筆圧で太さが大きく変わる。入り・抜きが細くなる）
 */
export type PenType = "ballpoint" | "pressure";

/** 描画データは画像ではなくストロークとして保持する */
export interface Stroke {
  id: string;
  points: Point[];
  color: PenColor;
  size: PenSize;
  /** 省略時は ballpoint（Phase 1 のデータとの互換のため） */
  pen?: PenType;
  /** 線幅の倍率（投げ縄で拡大縮小したとき用）。省略時は 1 */
  w?: number;
}

export interface Page {
  id: string;
  strokes: Stroke[];
  createdAt: number;
  updatedAt: number;
}

export type Tool = "pen" | "eraser" | "lasso";
export type Background = "plain" | "grid" | "dots";
/** 筆圧の感度: soft = 軽い力で太くなる / hard = 強く押さないと太くならない */
export type PressureCurve = "soft" | "normal" | "hard";
/** 手ぶれ補正の強さ */
export type Smoothing = "off" | "low" | "high";

export const COLOR_VALUES: Record<PenColor, string> = {
  black: "#1a1a1a",
  red: "#d62828",
  blue: "#1d4ed8",
};

export interface PenSpec {
  /** 筆圧 1.0 のときの線幅（px） */
  width: Record<PenSize, number>;
  /** 筆圧 0 のときの太さの比率 */
  minRatio: number;
  /** 書き始め・書き終わりを細くする長さ（px）。0 なら細くしない */
  taperStart: number;
  taperEnd: number;
}

export const PEN_SPECS: Record<PenType, PenSpec> = {
  ballpoint: { width: { thin: 2.8, thick: 5.6 }, minRatio: 0.72, taperStart: 0, taperEnd: 0 },
  pressure: { width: { thin: 5, thick: 10 }, minRatio: 0.1, taperStart: 6, taperEnd: 12 },
};

export const PRESSURE_GAMMA: Record<PressureCurve, number> = {
  soft: 0.55,
  normal: 1,
  hard: 1.7,
};

/** 新しい点を前の点にどれだけ寄せるか（大きいほど滑らかだが追従が遅れる） */
export const STREAMLINE: Record<Smoothing, number> = {
  off: 0,
  low: 0.3,
  high: 0.55,
};
