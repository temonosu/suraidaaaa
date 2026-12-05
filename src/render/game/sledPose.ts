/** ソリの見た目の傾き（REQ-SLED-19）。three に依存しない */
export interface SledViewTuning {
  readonly rollPerSpeed: number;
  readonly maxRoll: number;
  readonly yawPerSpeed: number;
  /** 急旋回の振り出し（REQ-SLED-22） */
  readonly driftYaw: number;
  readonly driftRoll: number;
  readonly driftFreq: number;
  readonly driftDamping: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/** 横速度からロール（z 軸まわり）とヨー（y 軸まわり）を求める。右（vx > 0）へ動くとき右へ傾き、右を向く */
export function sledTilt(vx: number, t: SledViewTuning): { roll: number; yaw: number } {
  return {
    roll: clamp(-vx * t.rollPerSpeed, -t.maxRoll, t.maxRoll),
    yaw: -vx * t.yawPerSpeed,
  };
}

/**
 * 急旋回の振り出しの目標（REQ-SLED-22）。−1..1。急旋回中は横の速さに応じて、それ以外は 0。
 * 正は右へ曲がる（後ろを左へ振り出す）
 */
export function driftTarget(vx: number, sharp: boolean, dashMaxLateralSpeed: number): number {
  if (!sharp || dashMaxLateralSpeed <= 0) return 0;
  return clamp((vx / dashMaxLateralSpeed) * 1.6, -1, 1);
}

/** 振り出しの状態（描画だけで持つ） */
export interface DriftState {
  amount: number;
  velocity: number;
}

/**
 * 振り出しを、減衰の弱いばねで目標へ追わせる（REQ-SLED-22）。急旋回が終わると少しゆり戻す。
 * dt は描画のフレーム時間（s）。大きな dt でも発散しないよう、細かく刻んで進める
 */
export function stepDrift(d: DriftState, target: number, dt: number, t: SledViewTuning): void {
  const w = t.driftFreq;
  const z = t.driftDamping;
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const acc = w * w * (target - d.amount) - 2 * z * w * d.velocity;
    d.velocity += acc * h;
    d.amount += d.velocity * h;
  }
}

/** 振り出しによるヨーとロールの足し分（rad）。REQ-SLED-19 の傾きと同じ向き */
export function driftTilt(amount: number, t: SledViewTuning): { roll: number; yaw: number } {
  return { roll: -amount * t.driftRoll, yaw: -amount * t.driftYaw };
}

/** 坂でのソリの前後の傾き（REQ-COURSE-07）。下り坂（勾配が負）で前に傾く（負） */
export function sledPitch(grade: number): number {
  return Math.atan(grade);
}
