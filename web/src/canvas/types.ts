/** ページ座標系での1点。p は筆圧（0〜1） */
export interface Point {
  x: number;
  y: number;
  p: number;
}

export type PenColor = "black" | "red" | "blue";
export type PenSize = "thin" | "thick";

/** 描画データは画像ではなくストロークとして保持する */
export interface Stroke {
  id: string;
  points: Point[];
  color: PenColor;
  size: PenSize;
}

export interface Page {
  id: string;
  strokes: Stroke[];
  createdAt: number;
  updatedAt: number;
}

export type Tool = "pen" | "eraser";
export type Background = "plain" | "grid" | "dots";

/** 1ページの固定サイズ（ページ座標 = CSS px） */
export const PAGE_WIDTH = 1600;
export const PAGE_HEIGHT = 2200;

export const COLOR_VALUES: Record<PenColor, string> = {
  black: "#1a1a1a",
  red: "#d62828",
  blue: "#1d4ed8",
};

export const SIZE_VALUES: Record<PenSize, number> = {
  thin: 2.6,
  thick: 5.5,
};
