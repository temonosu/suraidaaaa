/**
 * 調整値。操作感・見た目・難易度に関わる数値はここにだけ置く。
 * 値を変えたら、各機能の design.md の「調整値」表も同時に更新すること（AGENTS.md）。
 * 開発ビルドでは lil-gui からこのオブジェクトを直接書き換える。
 */

export type Vec3Tuple = [number, number, number];

export interface SledTuning {
  startSpeed: number;
  cruiseSpeed: number;
  accelTau: number;
  crashSpeedFactor: number;
  minSpeed: number;
  roadHalfWidth: number;
  halfWidth: number;
  steerGain: number;
  followTime: number;
  maxLateralSpeed: number;
  lateralAccel: number;
  dashDistance: number;
  dashDuration: number;
  dashMaxLateralSpeed: number;
}

export interface FlickTuning {
  flickWindowMs: number;
  flickMinSpeed: number;
  swipeMinDistance: number;
}

export interface Tuning {
  /** 001 design: 描画 */
  render: {
    maxPixelRatio: number;
    antialias: boolean;
    fov: number;
    near: number;
    far: number;
  };
  /** 001 design: 画面レイアウト */
  layout: {
    desktopAspect: number;
  };
  /** 002 design: ソリの運動 */
  sled: SledTuning;
  /** 002 design: 入力 */
  input: FlickTuning;
  /** 002 design: ソリの見た目の傾き */
  sledView: {
    rollPerSpeed: number;
    maxRoll: number;
    yawPerSpeed: number;
  };
  /** 001 design: デモシーン（003 / 004 で置き換える） */
  demo: {
    scrollSpeed: number;
    tileLength: number;
    roadWidth: number;
    cameraOffset: Vec3Tuple;
    lookAt: Vec3Tuple;
    fogNear: number;
    fogFar: number;
  };
}

export const tuning: Tuning = {
  render: {
    maxPixelRatio: 2,
    antialias: true,
    fov: 60,
    near: 0.1,
    far: 150,
  },
  layout: {
    // CSS（styles.css の 18/39）と同じ値。変えるときは両方を直す
    desktopAspect: 9 / 19.5,
  },
  sled: {
    startSpeed: 20,
    cruiseSpeed: 45,
    accelTau: 6,
    crashSpeedFactor: 0.55,
    minSpeed: 12,
    roadHalfWidth: 3.5,
    halfWidth: 0.4,
    steerGain: 9,
    followTime: 0.08,
    maxLateralSpeed: 16,
    lateralAccel: 160,
    dashDistance: 2.6,
    dashDuration: 0.18,
    dashMaxLateralSpeed: 30,
  },
  input: {
    flickWindowMs: 80,
    flickMinSpeed: 2.2,
    swipeMinDistance: 0.08,
  },
  sledView: {
    rollPerSpeed: 0.025,
    maxRoll: 0.35,
    yawPerSpeed: 0.012,
  },
  demo: {
    scrollSpeed: 20,
    tileLength: 60,
    roadWidth: 6,
    cameraOffset: [0, 3.5, 7],
    lookAt: [0, 1, -10],
    fogNear: 30,
    fogFar: 110,
  },
};
