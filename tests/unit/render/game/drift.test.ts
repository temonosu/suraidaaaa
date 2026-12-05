import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import {
  driftTarget,
  driftTilt,
  sledTilt,
  stepDrift,
  type DriftState,
} from '../../../../src/render/game/sledPose.ts';

const V = tuning.sledView;
const MAX = tuning.sled.dashMaxLateralSpeed;

describe('急旋回の振り出し（002）', () => {
  it('[REQ-SLED-22] 急旋回中だけ、横の速さの向きに振り出す', () => {
    expect(driftTarget(10, false, MAX)).toBe(0);
    expect(driftTarget(10, true, MAX)).toBeGreaterThan(0);
    expect(driftTarget(-10, true, MAX)).toBeLessThan(0);
    expect(driftTarget(MAX, true, MAX)).toBe(1);
    expect(driftTarget(-MAX * 3, true, MAX)).toBe(-1);
  });

  it('[REQ-SLED-22] 振り出しは目標へ近づき、急旋回が終わると少しゆり戻してから戻る', () => {
    const d: DriftState = { amount: 0, velocity: 0 };
    for (let i = 0; i < 30; i++) stepDrift(d, 1, 1 / 60, V);
    expect(d.amount).toBeGreaterThan(0.8);
    let min = d.amount;
    for (let i = 0; i < 120; i++) {
      stepDrift(d, 0, 1 / 60, V);
      min = Math.min(min, d.amount);
    }
    // 反対側へ少し揺れ戻る
    expect(min).toBeLessThan(-0.05);
    expect(min).toBeGreaterThan(-0.5);
    expect(Math.abs(d.amount)).toBeLessThan(0.02);
  });

  it('[REQ-SLED-22] 大きなフレーム時間でも発散しない', () => {
    const d: DriftState = { amount: 0, velocity: 0 };
    for (let i = 0; i < 20; i++) stepDrift(d, 1, 0.1, V);
    expect(d.amount).toBeGreaterThan(0.9);
    expect(d.amount).toBeLessThan(1.1);
  });

  it('[REQ-SLED-22] 振り出しのヨーとロールは、ふつうの傾きと同じ向きに足される', () => {
    const base = sledTilt(5, V);
    const drift = driftTilt(1, V);
    expect(Math.sign(drift.yaw)).toBe(Math.sign(base.yaw));
    expect(Math.sign(drift.roll)).toBe(Math.sign(base.roll));
    expect(Math.abs(drift.yaw)).toBeCloseTo(V.driftYaw);
  });
});
