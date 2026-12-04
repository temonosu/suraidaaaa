/**
 * 固定ステップの時間計算（ADR 0003）。DOM に依存しない純粋関数。
 */

export interface StepResult {
  /** このフレームで実行する固定ステップの回数 */
  readonly steps: number;
  /** 描画の補間係数（0 以上 1 未満） */
  readonly alpha: number;
  /** 次のフレームに持ち越す端数の時間（秒） */
  readonly accumulator: number;
}

/** 浮動小数点の誤差で 1 ステップ取りこぼさないための許容誤差 */
const EPSILON = 1e-9;

/**
 * 経過時間を固定ステップに分ける。
 * @param accumulator 前のフレームから持ち越した時間（秒）
 * @param frameDt このフレームの経過時間（秒）。負の値は 0、maxFrameDt を超える値は切り詰める
 * @param step 固定ステップの長さ（秒）
 * @param maxFrameDt 1フレームで進める時間の上限（処理落ち時の暴走防止）
 */
export function advance(
  accumulator: number,
  frameDt: number,
  step: number,
  maxFrameDt: number,
): StepResult {
  if (!(step > 0)) throw new Error(`step は正の値にしてください: ${step}`);
  const dt = Math.min(Math.max(frameDt, 0), maxFrameDt);
  let acc = accumulator + dt;
  const steps = Math.floor((acc + EPSILON) / step);
  acc = Math.max(acc - steps * step, 0);
  return { steps, alpha: Math.min(acc / step, 1 - EPSILON), accumulator: acc };
}
