/** ページ座標系での1点。p は筆圧（0〜1、感度カーブ適用後） */
export interface Point {
  x: number;
  y: number;
  p: number;
}

export type PenColor = "black" | "red" | "blue";
/** 蛍光マーカーの色 */
export type MarkerColor = "yellow" | "pink" | "green" | "sky";
export type PenSize = "thin" | "thick";
/**
 * ballpoint: ボールペン（太さがほぼ一定、筆圧はわずかに反映）
 * pressure:  万年筆（筆圧で太さが変わる。筆のような極端な強弱や長い入り・抜きはつけない）
 *            ※ id はデータ互換のため "pressure" のまま
 * marker:    蛍光マーカー（半透明に重なる太い線。下の文字は透けて見える）
 */
export type PenType = "ballpoint" | "pressure" | "marker";

/** 描画データは画像ではなくストロークとして保持する */
export interface Stroke {
  id: string;
  points: Point[];
  /** marker のときは MarkerColor */
  color: PenColor | MarkerColor;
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
/** 方眼・ドットの間隔 */
export type GridSize = "xs" | "s" | "m" | "l";
export const GRID_SIZES: Record<GridSize, number> = { xs: 20, s: 30, m: 40, l: 60 };
/** 筆圧の感度: soft = 軽い力で太くなる / hard = 強く押さないと太くならない */
export type PressureCurve = "soft" | "normal" | "hard";
/** 手ぶれ補正の強さ */
export type Smoothing = "off" | "low" | "high";

export const COLOR_VALUES: Record<PenColor, string> = {
  black: "#1a1a1a",
  red: "#d62828",
  blue: "#1d4ed8",
};

/** マーカーは乗算で重ねるので、不透明の明るい色にする（白の上ではこの色、文字の上では文字が透ける） */
export const MARKER_VALUES: Record<MarkerColor, string> = {
  yellow: "#fff176",
  pink: "#ffb3d9",
  green: "#b9f5a8",
  sky: "#a8dcff",
};

export interface PenSpec {
  /** 筆圧 1.0 のときの線幅（px） */
  width: Record<PenSize, number>;
  /** 筆圧 0 のときの太さの比率 */
  minRatio: number;
  /** 書き始め・書き終わりを細くする長さ（px）。0 なら細くしない */
  taperStart: number;
  taperEnd: number;
  /** 入り・抜きの先端での太さの比率（小さいほど尖る） */
  taperMin: number;
}

export const PEN_SPECS: Record<PenType, PenSpec> = {
  ballpoint: { width: { thin: 2.8, thick: 5.6 }, minRatio: 0.72, taperStart: 0, taperEnd: 0, taperMin: 1 },
  // 万年筆: 強弱は 0.42〜1 倍に収め、入り・抜きはごく短く（筆跡が平たく潰れないように）
  pressure: { width: { thin: 3.6, thick: 6.4 }, minRatio: 0.42, taperStart: 3, taperEnd: 5, taperMin: 0.6 },
  marker: { width: { thin: 14, thick: 26 }, minRatio: 1, taperStart: 0, taperEnd: 0, taperMin: 1 },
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
