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
 * 指を離した瞬間のフリックを判定する（REQ-SLED-10, 12）。
 * 離す直前 flickWindowMs の横速度（画面幅/秒）がしきい値以上なら、その向きを返す。
 */
export function detectFlick(samples: readonly MoveSample[], releaseT: number, t: FlickTuning): Dir {
  const from = releaseT - t.flickWindowMs;
  const recent = samples.filter((s) => s.t >= from && s.t <= releaseT);
  const first = recent[0];
  const last = recent[recent.length - 1];
  if (!first || !last || recent.length < 2) return 0;
  // 時間幅が短すぎると速度が過大になるので、窓の長さの半分を下限にする
  const span = Math.max(last.t - first.t, t.flickWindowMs / 2) / 1000;
  const velocity = (last.x - first.x) / span;
  if (Math.abs(velocity) < t.flickMinSpeed) return 0;
  return velocity > 0 ? 1 : -1;
}
