import type { SledTuning } from '../../config/tuning.ts';
import type { Dir } from '../types.ts';

/** ソリの状態（002 design）。stepSled がステップ内で書き換える */
export interface SledState {
  /** 進んだ距離（m）。ワールド座標の z = -distance */
  distance: number;
  /** 前進速度（m/s） */
  speed: number;
  /** 横位置（m） */
  x: number;
  /** 目標横位置（m） */
  targetX: number;
  /** 横速度（m/s） */
  vx: number;
  /** 横ダッシュの残り時間（s）。0 なら非ダッシュ */
  dashTime: number;
  dashDir: Dir;
}

export function createSledState(t: SledTuning): SledState {
  return { distance: 0, speed: t.startSpeed, x: 0, targetX: 0, vx: 0, dashTime: 0, dashDir: 0 };
}

export function copySledState(from: SledState, to: SledState): void {
  to.distance = from.distance;
  to.speed = from.speed;
  to.x = from.x;
  to.targetX = from.targetX;
  to.vx = from.vx;
  to.dashTime = from.dashTime;
  to.dashDir = from.dashDir;
}
