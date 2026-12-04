/** ソリの見た目の傾き（REQ-SLED-19）。three に依存しない */
export interface SledViewTuning {
  readonly rollPerSpeed: number;
  readonly maxRoll: number;
  readonly yawPerSpeed: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/** 横速度からロール（z 軸まわり）とヨー（y 軸まわり）を求める。右（vx > 0）へ動くとき右へ傾き、右を向く */
export function sledTilt(vx: number, t: SledViewTuning): { roll: number; yaw: number } {
  return {
    roll: clamp(-vx * t.rollPerSpeed, -t.maxRoll, t.maxRoll),
    yaw: -vx * t.yawPerSpeed,
  };
}

/** 坂でのソリの前後の傾き（REQ-COURSE-07）。下り坂（勾配が負）で前に傾く（負） */
export function sledPitch(grade: number): number {
  return Math.atan(grade);
}
