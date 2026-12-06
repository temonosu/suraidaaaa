import { describe, expect, it } from 'vitest';
import { tuning, type TitleShotTuning } from '../../../../src/config/tuning.ts';
import { titleCameraPose } from '../../../../src/render/game/titleCamera.ts';

const shot = (name: string, duration: number, x: number): TitleShotTuning => ({
  name,
  duration,
  fov: 10 * duration,
  eye: [0, x, 1],
  eyeEnd: [10, x, 1],
  look: [5, 0, 0],
  lookEnd: [5, 0, 0],
});
const shots = [shot('a', 2, 0), shot('b', 3, 1)];

describe('タイトルのカメラワーク', () => {
  it('[REQ-FLOW-01] 時間で撮り方が順に切り替わり（カット）、最後のあとは最初に戻る', () => {
    expect(titleCameraPose(shots, 0).shot).toBe(0);
    expect(titleCameraPose(shots, 1.99).shot).toBe(0);
    expect(titleCameraPose(shots, 2.01).shot).toBe(1);
    expect(titleCameraPose(shots, 2.01).fov).toBe(30);
    expect(titleCameraPose(shots, 4.99).shot).toBe(1);
    expect(titleCameraPose(shots, 5.01).shot).toBe(0);
    expect(titleCameraPose(shots, 12.5).shot).toBe(1);
  });

  it('[REQ-FLOW-01] 撮り方の中では、開始から終わりへなめらかに動く', () => {
    expect(titleCameraPose(shots, 0).eye[0]).toBeCloseTo(0);
    expect(titleCameraPose(shots, 1).eye[0]).toBeCloseTo(5);
    expect(titleCameraPose(shots, 1.999).eye[0]).toBeGreaterThan(9.99);
    // 動き出しと終わりはゆっくり（smoothstep）
    const early = titleCameraPose(shots, 0.2).eye[0];
    const mid = titleCameraPose(shots, 1.1).eye[0] - titleCameraPose(shots, 0.9).eye[0];
    expect(early).toBeLessThan(mid);
  });

  it('[REQ-FLOW-01] 調整値の撮り方は、全体・ドアップ・望遠風・上から。望遠風は画角が狭く、上からはカメラが高い', () => {
    const s = tuning.title.shots;
    expect(s.map((x) => x.name)).toEqual(['全体', 'ドアップ', '望遠風', '上から']);
    const by = (n: string): TitleShotTuning => s.find((x) => x.name === n) as TitleShotTuning;
    expect(by('望遠風').fov).toBeLessThan(by('全体').fov / 3);
    expect(by('上から').eye[2]).toBeGreaterThan(5);
    // 上からでも、見る点は真下からずらす（カメラの上の向きが定まるように）
    expect(Math.abs(by('上から').look[0] - by('上から').eye[0])).toBeGreaterThan(0.1);
    for (const x of s) expect(x.duration).toBeGreaterThan(0);
  });
});
