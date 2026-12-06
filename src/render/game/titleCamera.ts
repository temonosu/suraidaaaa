import type { TitleShotTuning, Vec3Tuple } from '../../config/tuning.ts';

/** カメラの位置と見る点（[ソリの原点からの前方 m, 横 m, 道からの高さ m]）と縦の視野角 */
export interface TitleCameraPose {
  readonly eye: Vec3Tuple;
  readonly look: Vec3Tuple;
  readonly fov: number;
  /** いま使っている撮り方の番号 */
  readonly shot: number;
}

const smooth = (k: number): number => k * k * (3 - 2 * k);
const mix = (a: Vec3Tuple, b: Vec3Tuple, k: number): Vec3Tuple => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/**
 * タイトルのカメラワーク（007 REQ-FLOW-01。純粋関数）。
 * 撮り方を duration 秒ずつ順に使い（切り替えはカット）、最後のあとは最初に戻る。
 * 撮り方の中では、開始から終わりへなめらかに動かす
 */
export function titleCameraPose(shots: readonly TitleShotTuning[], time: number): TitleCameraPose {
  const total = shots.reduce((a, s) => a + Math.max(s.duration, 0), 0);
  const first = shots[0];
  if (!first || total <= 0) {
    throw new Error('title.shots に撮り方がありません');
  }
  let t = ((time % total) + total) % total;
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i] as TitleShotTuning;
    const d = Math.max(s.duration, 0);
    if (t < d || i === shots.length - 1) {
      const k = smooth(Math.min(Math.max(d > 0 ? t / d : 0, 0), 1));
      return { eye: mix(s.eye, s.eyeEnd, k), look: mix(s.look, s.lookEnd, k), fov: s.fov, shot: i };
    }
    t -= d;
  }
  return { eye: first.eye, look: first.look, fov: first.fov, shot: 0 };
}
