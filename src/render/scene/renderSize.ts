export interface RenderSize {
  /** CSS ピクセルでの幅 */
  readonly width: number;
  /** CSS ピクセルでの高さ */
  readonly height: number;
  /** renderer.setPixelRatio に渡す値 */
  readonly pixelRatio: number;
  readonly aspect: number;
}

/**
 * 表示領域の大きさから、描画サイズとピクセル比を求める（REQ-SETUP-09）。
 * ピクセル比は maxPixelRatio を上限にする。
 */
export function computeRenderSize(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
  maxPixelRatio: number,
): RenderSize {
  const width = Math.max(1, Math.floor(cssWidth));
  const height = Math.max(1, Math.floor(cssHeight));
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const pixelRatio = Math.min(dpr, maxPixelRatio);
  return { width, height, pixelRatio, aspect: width / height };
}
