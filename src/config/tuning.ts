/**
 * 調整値。操作感・見た目・難易度に関わる数値はここにだけ置く。
 * 値を変えたら、各機能の design.md の「調整値」表も同時に更新すること（AGENTS.md）。
 * 開発ビルドでは lil-gui からこのオブジェクトを直接書き換える。
 */

export type Vec3Tuple = [number, number, number];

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
