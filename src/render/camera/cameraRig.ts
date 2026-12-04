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
  /** ソリからの距離の倍率（1 以上。ドリーズーム、REQ-CAM-03） */
  dolly: number;
  /** kickFov で上乗せしている視野角（度）。0 へなめらかに戻る */
  fovKick: number;
  /** 今の縦の視野角（度）。dolly と fovKick から求める */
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
  return { camX: 0, dolly: 1, fovKick: 0, fov: t.fov, roll: 0, trauma: 0, time: 0 };
}

/** 速度から、ソリからの距離の倍率の目標を求める（REQ-CAM-03） */
export function targetDolly(speed: number, t: CameraTuning): number {
  const span = Math.max(t.dollySpeedHigh - t.dollySpeedLow, 1e-6);
  const k = clamp((speed - t.dollySpeedLow) / span, 0, 1);
  return 1 + t.dollyPull * k;
}

/**
 * 距離の倍率 dolly のときの視野角（度）。距離が dolly 倍になった分だけ視野角を狭め、
 * 画面上のソリの大きさを保つ（ドリーズーム。tan(fov/2) × 距離 が一定）
 */
export function dollyFov(dolly: number, t: CameraTuning): number {
  const half = (t.fov * Math.PI) / 360;
  return (Math.atan(Math.tan(half) / dolly) * 360) / Math.PI;
}

/** 1フレーム分カメラを進める（REQ-CAM-02〜06） */
export function stepCameraRig(
  rig: CameraRig,
  target: CameraTarget,
  dt: number,
  t: CameraTuning,
): void {
  rig.camX += (target.x * t.followRatio - rig.camX) * smoothing(dt, t.lateralTau);
  rig.dolly += (targetDolly(target.speed, t) - rig.dolly) * smoothing(dt, t.dollyTau);
  rig.fovKick -= rig.fovKick * smoothing(dt, t.fovTau);
  rig.fov = dollyFov(rig.dolly, t) + rig.fovKick;
  const rollGoal = clamp(-target.vx * t.rollPerSpeed, -t.maxRoll, t.maxRoll);
  rig.roll += (rollGoal - rig.roll) * smoothing(dt, t.rollTau);
  rig.trauma = Math.max(0, rig.trauma - t.traumaDecay * dt);
  rig.time += dt;
}

/** 視野角を一気に広げる（REQ-CAM-03、006 REQ-FEEL-14）。その後は fovTau でなめらかに戻る */
export function kickFov(rig: CameraRig, degrees: number): void {
  rig.fovKick += degrees;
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

/**
 * カメラの位置・注視点・視野角・ロール（REQ-CAM-01）。
 * ドリーズーム（REQ-CAM-03）：カメラを視線の向きのまま後ろへ下げ、ソリまでの奥行きを dolly 倍にする。
 * 視野角も dolly に合わせて狭めるので、画面上のソリの大きさと位置は変わらない
 */
export function cameraPose(rig: CameraRig, target: CameraTarget, t: CameraTuning): CameraPose {
  const [sx, sy] = shakeOffset(rig, t);
  const h = target.y * t.heightFollow;
  const px = rig.camX;
  const py = h + t.offsetY;
  const pz = target.z + t.offsetZ;
  const lx = rig.camX * t.lookRatio + target.x * (1 - t.lookRatio);
  const ly = t.lookHeight + h;
  const lz = target.z - t.lookAhead;
  const len = Math.hypot(lx - px, ly - py, lz - pz);
  const vx = (lx - px) / len;
  const vy = (ly - py) / len;
  const vz = (lz - pz) / len;
  const depth = (target.x - px) * vx + (target.y - py) * vy + (target.z - pz) * vz;
  const back = depth * (rig.dolly - 1);
  return {
    position: [px - vx * back + sx, py - vy * back + sy, pz - vz * back],
    lookAt: [lx, ly, lz],
    fov: rig.fov,
    roll: rig.roll,
  };
}
