/**
 * 速度の演出の強さ（REQ-FEEL-09）。three に依存しない純粋な関数。
 * 速度は m/s。戻り値は 0 以上（集中線と雪しぶきは 0..1）。
 */

/** 演出が始まる速度と、最大になる速度 */
const LOW = 25;
const HIGH = 65;

const clamp01 = (v: number): number => Math.min(Math.max(v, 0), 1);
const norm = (speed: number): number => clamp01((speed - LOW) / (HIGH - LOW));

/** 集中線の濃さ 0..1 */
export function speedLineIntensity(speed: number, boosting: boolean): number {
  const base = norm(speed) * 0.7;
  return clamp01(boosting ? base + 0.4 : base);
}

/** ジェット炎の長さの倍率（ちらつきを含む）。t は秒 */
export function flameScale(speed: number, boosting: boolean, t: number): number {
  const flicker = 1 + 0.12 * Math.sin(t * 53) + 0.08 * Math.sin(t * 31 + 1.3);
  const base = 0.5 + norm(speed) * 0.8;
  return (boosting ? base * 1.8 : base) * flicker;
}

/** 雪しぶきの量 0..1（空中では出さない） */
export function sprayRate(speed: number, airborne: boolean): number {
  return airborne ? 0 : clamp01(0.15 + norm(speed) * 0.85);
}

/**
 * 曲がるときの雪煙の量（REQ-SNOW-04。012 design）。0..1。
 * 空中では 0。横の速さが最高速度の minRatio 倍を超えたら出し始め、最高速度で 1
 */
export function carveRate(
  vx: number,
  maxLateralSpeed: number,
  airborne: boolean,
  minRatio: number,
): number {
  if (airborne || maxLateralSpeed <= 0) return 0;
  const r = Math.min(Math.abs(vx) / maxLateralSpeed, 1);
  if (r <= minRatio) return 0;
  const u = (r - minRatio) / (1 - minRatio);
  return u * u * (3 - 2 * u);
}
