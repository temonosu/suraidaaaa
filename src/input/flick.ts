import type { FlickTuning } from '../config/tuning.ts';
import type { Dir } from '../sim/types.ts';

/** 指の位置のサンプル */
export interface MoveSample {
  /** 時刻（ms） */
  readonly t: number;
  /** 横位置。画面幅を 1 とした割合 */
  readonly x: number;
}

/**
 * 時刻 now の直前 windowMs の、指の横速度（画面幅/秒）。サンプルが足りなければ 0
 */
export function fingerVelocity(
  samples: readonly MoveSample[],
  now: number,
  windowMs: number,
): number {
  const from = now - windowMs;
  let first: MoveSample | undefined;
  let last: MoveSample | undefined;
  let count = 0;
  for (const s of samples) {
    if (s.t < from || s.t > now) continue;
    first ??= s;
    last = s;
    count++;
  }
  if (!first || !last || count < 2) return 0;
  // 時間幅が短すぎると速度が過大になるので、窓の長さの半分を下限にする
  const span = Math.max(last.t - first.t, windowMs / 2) / 1000;
  return (last.x - first.x) / span;
}

/**
 * 指を離した瞬間のフリックを判定する（REQ-SLED-10, 12）。
 * 離す直前 flickWindowMs の横速度（画面幅/秒）がしきい値以上なら、その向きを返す。
 */
export function detectFlick(samples: readonly MoveSample[], releaseT: number, t: FlickTuning): Dir {
  const velocity = fingerVelocity(samples, releaseT, t.flickWindowMs);
  if (Math.abs(velocity) < t.flickMinSpeed) return 0;
  return velocity > 0 ? 1 : -1;
}

/**
 * ドラッグ中の急旋回を判定する（REQ-SLED-20, 12）。
 * 直前 flickWindowMs の指の横速度が sharpMinSpeed 以上なら、その向きを返す
 */
export function detectSharp(samples: readonly MoveSample[], now: number, t: FlickTuning): Dir {
  const velocity = fingerVelocity(samples, now, t.flickWindowMs);
  if (Math.abs(velocity) < t.sharpMinSpeed) return 0;
  return velocity > 0 ? 1 : -1;
}
