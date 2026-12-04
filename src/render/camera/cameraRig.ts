import type { CameraTuning } from '../../config/tuning.ts';

/** カメラが追うもの（ソリの描画用の状態） */
export interface CameraTarget {
  readonly x: number;
  readonly y: number;
  /** ワールド座標の z（= -distance） */
  readonly z: number;
  readonly vx: number;
  readonly speed: number;
  /** 路面の横の傾きに合わせてカメラを傾ける角度（rad。011 REQ-COURSE-10）。省略時は 0 */
  readonly bank?: number;
  /**
   * 道の分岐で、道が広がって動いた横位置（m。011 REQ-COURSE-12）。省略時は 0。
   * カメラの横の追従はこれを除いた位置で計算し、あとで足す（分離帯の上に寄らない）
   */
  readonly shift?: number;
}

/** 追従カメラの状態（003 design）。three に依存しない */
export interface CameraRig {
  camX: number;
  fov: number;
  roll: number;
  /** 揺れの強さ 0..1 */
  trauma: number;
  /** 揺れの疑似ノイズ用の時間 */
  time: number;
}

export interface CameraPose {
  readonly position: [number, number, number];
  readonly lookAt: [number, number, number];
  readonly fov: number;
  readonly roll: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/** フレームレートに依存しない平滑化係数（REQ-CAM-06） */
export const smoothing = (dt: number, tau: number): number =>
  tau <= 0 ? 1 : 1 - Math.exp(-dt / tau);

export function createCameraRig(t: CameraTuning): CameraRig {
  return { camX: 0, fov: t.fovMin, roll: 0, trauma: 0, time: 0 };
}

/** 速度から目標の視野角を求める（REQ-CAM-03） */
export function targetFov(speed: number, t: CameraTuning): number {
  const span = Math.max(t.fovSpeedHigh - t.fovSpeedLow, 1e-6);
  const k = clamp((speed - t.fovSpeedLow) / span, 0, 1);
  return t.fovMin + (t.fovMax - t.fovMin) * k;
}

/** 1フレーム分カメラを進める（REQ-CAM-02〜06） */
export function stepCameraRig(
  rig: CameraRig,
  target: CameraTarget,
  dt: number,
  t: CameraTuning,
): void {
  rig.camX += (target.x * t.followRatio - rig.camX) * smoothing(dt, t.lateralTau);
  rig.fov += (targetFov(target.speed, t) - rig.fov) * smoothing(dt, t.fovTau);
  const rollGoal = clamp(-target.vx * t.rollPerSpeed, -t.maxRoll, t.maxRoll);
  rig.roll += (rollGoal - rig.roll) * smoothing(dt, t.rollTau);
  rig.trauma = Math.max(0, rig.trauma - t.traumaDecay * dt);
  rig.time += dt;
}

/** 視野角を一気に広げる（REQ-CAM-03、006 REQ-FEEL-14）。その後は fovTau でなめらかに戻る */
export function kickFov(rig: CameraRig, degrees: number): void {
  rig.fov += degrees;
}

/** 揺れを足す（REQ-CAM-05）。0..1 に丸める */
export function addTrauma(rig: CameraRig, amount: number): void {
  rig.trauma = clamp(rig.trauma + amount, 0, 1);
}

/** 揺れのずれ（決定的な疑似ノイズ） */
export function shakeOffset(rig: CameraRig, t: CameraTuning): [number, number] {
  const amp = t.maxShake * rig.trauma * rig.trauma;
  const sx = (Math.sin(rig.time * 37) + Math.sin(rig.time * 59 + 1.7)) / 2;
  const sy = (Math.sin(rig.time * 43 + 0.6) + Math.sin(rig.time * 71 + 2.9)) / 2;
  return [amp * sx, amp * sy];
}

/** カメラの位置・注視点・視野角・ロール（REQ-CAM-01） */
export function cameraPose(rig: CameraRig, target: CameraTarget, t: CameraTuning): CameraPose {
  const [sx, sy] = shakeOffset(rig, t);
  const h = target.y * t.heightFollow;
  return {
    position: [rig.camX + sx, h + t.offsetY + sy, target.z + t.offsetZ],
    lookAt: [
      rig.camX * t.lookRatio + target.x * (1 - t.lookRatio),
      t.lookHeight + h,
      target.z - t.lookAhead,
    ],
    fov: rig.fov,
    roll: rig.roll,
  };
}
