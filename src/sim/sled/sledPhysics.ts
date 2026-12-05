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

/**
 * 横移動：ソリの重み（加速度・減速度・速度の上限）で目標へ近づく。道幅の制限（REQ-SLED-06, 07, 20）。
 * 減速度の上限で減速して、目標でちょうど止まれる速さを目指す
 */
export function stepLateral(
  s: SledState,
  dt: number,
  t: SledTuning,
  b: LateralBounds = roadBounds(t),
): void {
  const sharp = s.dashTime > 0;
  const maxV = sharp ? t.dashMaxLateralSpeed : t.maxLateralSpeed;
  const acc = sharp ? t.sharpAccel : t.lateralAccel;
  const brk = sharp ? t.sharpBrake : t.lateralBrake;
  const e = s.targetX - s.x;
  // 1 ステップずつ brk * dt ずつ減速して、ちょうど目標で止まれる速さ（固定ステップでの式）
  const h = (brk * dt) / 2;
  const desired = Math.sign(e) * Math.min(maxV, Math.sqrt(h * h + 2 * brk * Math.abs(e)) - h);
  const dv = desired - s.vx;
  // 速くするときは加速度、遅くする（逆へ向ける）ときは減速度の上限
  const speeding = s.vx === 0 || Math.sign(dv) === Math.sign(s.vx);
  // 目標へ向かって減速するときは、目標で止まるのに要る分まで（急旋回の減速度の上限まで）強く減速する。
  // 急旋回が終わったあとの速さで、目標を大きく行き過ぎないように
  const approaching = e !== 0 && Math.sign(e) === Math.sign(s.vx);
  const need = approaching ? (s.vx * s.vx) / (2 * Math.abs(e)) : 0;
  const stop = Math.min(Math.max(brk, need), Math.max(t.sharpBrake, brk));
  const lim = (speeding ? acc : stop) * dt;
  s.vx += clamp(dv, -lim, lim);
  const next = s.x + s.vx * dt;
  if (e * (s.targetX - next) < 0 && Math.abs(s.vx) <= 2 * stop * dt) {
    // 着いた（遅い速さで目標を通り過ぎるステップ）
    s.x = s.targetX;
    s.vx = 0;
  } else {
    // 速いまま通り過ぎるときは、慣性で行き過ぎてから戻る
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
  // 速いドラッグの急旋回（REQ-SLED-20）。指が速い間は続け、遅くなってから sharpHold で終える
  const sharp = input.sharp ?? 0;
  if (sharp !== 0) {
    s.dashTime = Math.max(s.dashTime, t.sharpHold);
    s.dashDir = sharp;
  }
  if (input.flick !== 0) {
    s.targetX = clamp(s.targetX + input.flick * t.dashDistance, b.lo, b.hi);
    s.dashTime = t.dashDuration;
    s.dashDir = input.flick;
  }
}

/** 急旋回の減速（REQ-SLED-21）。雪を削った分、横の速さに応じて前進速度を落とす */
export function applySharpDrag(s: SledState, dt: number, t: SledTuning): void {
  if (s.dashTime <= 0 || t.sharpSpeedLoss <= 0) return;
  const r = Math.min(Math.abs(s.vx) / Math.max(t.dashMaxLateralSpeed, 1e-6), 1);
  const floor = Math.min(t.minSpeed, s.speed);
  s.speed = Math.max(s.speed - t.sharpSpeedLoss * r * dt, floor);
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
  applySharpDrag(s, dt, t);
  stepLateral(s, dt, t, b);
}

/** 衝突時の減速（REQ-SLED-03）。横の状態には触れない */
export function applyCrash(s: SledState, t: SledTuning): void {
  s.speed = Math.max(s.speed * t.crashSpeedFactor, Math.min(t.minSpeed, s.speed));
}
