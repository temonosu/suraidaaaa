import type { SledTuning } from '../../config/tuning.ts';
import type { InputFrame } from '../types.ts';
import type { SledState } from './sledState.ts';

export interface SledParams {
  /** 巡航最高速度（m/s）。ステージの区間やブースト（006）で変わる */
  readonly cruiseSpeed: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/** 目標にこれより近く、横速度も小さければ、目標にぴたりと合わせる（数値上の誤差を残さないため。調整値ではない） */
const SNAP_DISTANCE = 0.005;
const SNAP_SPEED = 0.5;

/** ソリの中心が動ける横方向の範囲（道幅の半分 − ソリの半幅） */
export function lateralLimit(t: SledTuning): number {
  return Math.max(t.roadHalfWidth - t.halfWidth, 0);
}

/** ソリの中心が動ける横位置の範囲 [lo, hi]（m） */
export interface LateralBounds {
  readonly lo: number;
  readonly hi: number;
}

/** ふつうの道の範囲（±lateralLimit） */
export function roadBounds(t: SledTuning): LateralBounds {
  const limit = lateralLimit(t);
  return { lo: -limit, hi: limit };
}

/**
 * 道の分岐（011 REQ-COURSE-12）を含めた範囲。spread は左右の道の中心の横位置、side はソリのいる側。
 * 分離帯（半分の幅 spread − 道幅の半分）があれば、その側の道の内側だけ
 */
export function forkBounds(t: SledTuning, spread: number, side: -1 | 1): LateralBounds {
  const outer = Math.max(t.roadHalfWidth + spread - t.halfWidth, 0);
  const inner = spread - t.roadHalfWidth + t.halfWidth;
  if (inner <= 0) return { lo: -outer, hi: outer };
  return side > 0 ? { lo: inner, hi: outer } : { lo: -outer, hi: -inner };
}

/** 前進と自動加速（REQ-SLED-01, 02） */
export function stepForward(s: SledState, dt: number, t: SledTuning, p: SledParams): void {
  s.speed += (p.cruiseSpeed - s.speed) * (1 - Math.exp(-dt / t.accelTau));
  s.distance += s.speed * dt;
}

/** 横移動：目標への追従、速度と加速度の上限、道幅の制限（REQ-SLED-06, 07） */
export function stepLateral(
  s: SledState,
  dt: number,
  t: SledTuning,
  b: LateralBounds = roadBounds(t),
): void {
  const maxV = s.dashTime > 0 ? t.dashMaxLateralSpeed : t.maxLateralSpeed;
  const desired = clamp((s.targetX - s.x) / t.followTime, -maxV, maxV);
  const maxDv = t.lateralAccel * dt;
  s.vx += clamp(desired - s.vx, -maxDv, maxDv);
  // 目標を飛び越さない
  const next = s.x + s.vx * dt;
  if ((s.targetX - s.x) * (s.targetX - next) < 0) {
    s.x = s.targetX;
    s.vx = 0;
  } else {
    s.x = next;
  }
  if (Math.abs(s.targetX - s.x) < SNAP_DISTANCE && Math.abs(s.vx) < SNAP_SPEED) {
    s.x = s.targetX;
    s.vx = 0;
  }
  if (s.x <= b.lo || s.x >= b.hi) {
    s.x = clamp(s.x, b.lo, b.hi);
    s.vx = 0;
  }
  if (s.dashTime > 0) {
    s.dashTime = Math.max(s.dashTime - dt, 0);
    if (s.dashTime === 0) s.dashDir = 0;
  }
}

/** 入力を目標横位置に反映する（REQ-SLED-04, 07, 08, 11, 13） */
export function applyInput(
  s: SledState,
  input: InputFrame,
  t: SledTuning,
  b: LateralBounds = roadBounds(t),
): void {
  // 端を超えた分は捨てる（蓄積しない）
  s.targetX = clamp(s.targetX + input.steer * t.steerGain, b.lo, b.hi);
  if (input.flick !== 0) {
    s.targetX = clamp(s.targetX + input.flick * t.dashDistance, b.lo, b.hi);
    s.dashTime = t.dashDuration;
    s.dashDir = input.flick;
  }
}

/** 1 固定ステップ分ソリを進める（REQ-SLED-18：同じ入力列なら同じ結果） */
export function stepSled(
  s: SledState,
  input: InputFrame,
  dt: number,
  t: SledTuning,
  p: SledParams,
  b: LateralBounds = roadBounds(t),
): void {
  applyInput(s, input, t, b);
  stepForward(s, dt, t, p);
  stepLateral(s, dt, t, b);
}

/** 衝突時の減速（REQ-SLED-03）。横の状態には触れない */
export function applyCrash(s: SledState, t: SledTuning): void {
  s.speed = Math.max(s.speed * t.crashSpeedFactor, Math.min(t.minSpeed, s.speed));
}
