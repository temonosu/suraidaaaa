/** WebGL2 の対応判定に必要な、canvas の最小限の形 */
export interface CanvasLike {
  getContext(contextId: 'webgl2'): unknown;
}

/**
 * ブラウザが WebGL2 に対応しているかを判定する（REQ-SETUP-13）。
 * three は r163 以降 WebGL1 をサポートしないため、初期化の前に必ず呼ぶ。
 */
export function isWebGL2Supported(
  createCanvas: () => CanvasLike = () => document.createElement('canvas'),
): boolean {
  try {
    return Boolean(createCanvas().getContext('webgl2'));
  } catch {
    return false;
  }
}
