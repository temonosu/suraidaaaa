import { describe, expect, it } from 'vitest';
import { tuning, type SledTuning } from '../../../../src/config/tuning.ts';
import { createSledState, type SledState } from '../../../../src/sim/sled/sledState.ts';
import { stepSled, type SledParams } from '../../../../src/sim/sled/sledPhysics.ts';
import { NO_INPUT, type InputFrame } from '../../../../src/sim/types.ts';
import { eventTypes, makeSim, run as runSim } from '../game/helpers.ts';

const DT = 1 / 60;
const T: SledTuning = { ...tuning.sled };
const P: SledParams = { cruiseSpeed: T.cruiseSpeed };

/** 目標を target に置いて、steps ステップ進める。各ステップの横速度を返す */
function moveTo(
  s: SledState,
  target: number,
  steps: number,
  input: InputFrame = NO_INPUT,
): number[] {
  s.targetX = target;
  const vs: number[] = [];
  for (let i = 0; i < steps; i++) {
    stepSled(s, input, DT, T, P);
    vs.push(s.vx);
  }
  return vs;
}

describe('ソリの重み（002）', () => {
  it('[REQ-SLED-06] 動き出しは加速度の上限でだんだん速くなり、横速度の上限を超えない', () => {
    const s = createSledState(T);
    const vs = moveTo(s, 3, 90);
    let prev = 0;
    for (const v of vs) {
      expect(v - prev).toBeLessThanOrEqual(T.lateralAccel * DT + 1e-9);
      expect(Math.abs(v)).toBeLessThanOrEqual(T.maxLateralSpeed + 1e-9);
      prev = v;
    }
    // 1 ステップ目はまだ遅い（すぐには最高速にならない）
    expect(vs[0]).toBeLessThan(T.maxLateralSpeed * 0.1);
    expect(Math.max(...vs)).toBeCloseTo(T.maxLateralSpeed, 5);
  });

  it('[REQ-SLED-06] 止まるときは減速度の上限でだんだん遅くなり、目標を行き過ぎずにぴたりと止まる', () => {
    const s = createSledState(T);
    const vs = moveTo(s, 3, 120);
    let peak = 0;
    for (let i = 1; i < vs.length; i++) {
      const prev = vs[i - 1] ?? 0;
      const v = vs[i] ?? 0;
      peak = Math.max(peak, v);
      // 減速のときの変化は減速度の上限まで（目標に着いて 0 にするステップを除く）
      if (v < prev && v !== 0) expect(prev - v).toBeLessThanOrEqual(T.lateralBrake * DT + 1e-6);
    }
    expect(s.x).toBe(3);
    expect(s.vx).toBe(0);
  });

  it('[REQ-SLED-06] 指を止めても、ソリはすぐには止まらず少し滑ってから止まる', () => {
    const s = createSledState(T);
    // 目標を一定の速さで動かし（ドラッグ。約 4.3 m/s）、途中で指を止める
    for (let i = 0; i < 30; i++) stepSled(s, { steer: 0.008, flick: 0 }, DT, T, P);
    const xWhenStopped = s.x;
    expect(s.vx).toBeGreaterThan(3);
    for (let i = 0; i < 6; i++) stepSled(s, NO_INPUT, DT, T, P);
    expect(s.x).toBeGreaterThan(xWhenStopped + 0.2);
    expect(s.vx).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) stepSled(s, NO_INPUT, DT, T, P);
    expect(s.x).toBeCloseTo(s.targetX, 9);
    expect(s.vx).toBe(0);
  });

  it('[REQ-SLED-06] 目標が急に逆へ動くと、慣性で少し行き過ぎてから戻る', () => {
    const s = createSledState(T);
    moveTo(s, 3, 20);
    const v = s.vx;
    expect(v).toBeGreaterThan(2);
    s.targetX = s.x;
    let max = s.x;
    for (let i = 0; i < 90; i++) {
      stepSled(s, NO_INPUT, DT, T, P);
      max = Math.max(max, s.x);
    }
    expect(max).toBeGreaterThan(s.targetX + 0.05);
    expect(s.x).toBeCloseTo(s.targetX, 9);
  });
});

describe('急旋回（002）', () => {
  it('[REQ-SLED-20] 指を速く動かしている間は、上限が上がって素早く曲がれる', () => {
    const plain = createSledState(T);
    const sharp = createSledState(T);
    moveTo(plain, 3, 18);
    moveTo(sharp, 3, 18, { steer: 0, flick: 0, sharp: 1 });
    expect(sharp.x).toBeGreaterThan(plain.x * 1.8);
    expect(Math.abs(sharp.vx)).toBeLessThanOrEqual(T.dashMaxLateralSpeed + 1e-9);
    expect(sharp.dashTime).toBeGreaterThan(0);
    expect(sharp.dashDir).toBe(1);
  });

  it('[REQ-SLED-20] 指が遅くなってから sharpHold で終わり、その後も目標を行き過ぎずに止まる', () => {
    const s = createSledState(T);
    s.targetX = 2.5;
    stepSled(s, { steer: 0, flick: 0, sharp: 1 }, DT, T, P);
    expect(s.dashTime).toBeCloseTo(T.sharpHold - DT, 9);
    let ended = -1;
    let max = 0;
    for (let i = 1; i < 120; i++) {
      stepSled(s, NO_INPUT, DT, T, P);
      if (ended < 0 && s.dashTime === 0) ended = i;
      max = Math.max(max, s.x);
    }
    expect(Math.abs(ended - T.sharpHold / DT)).toBeLessThanOrEqual(1.5);
    expect(s.dashDir).toBe(0);
    expect(max).toBeLessThanOrEqual(2.5 + 1e-9);
    expect(s.x).toBe(2.5);
  });

  it('[REQ-SLED-11] フリックの横ダッシュも急旋回の上限で動き、行き過ぎずに止まる', () => {
    const s = createSledState(T);
    stepSled(s, { steer: 0, flick: 1 }, DT, T, P);
    let max = 0;
    let maxV = 0;
    for (let i = 0; i < 60; i++) {
      stepSled(s, NO_INPUT, DT, T, P);
      max = Math.max(max, s.x);
      maxV = Math.max(maxV, Math.abs(s.vx));
    }
    expect(maxV).toBeGreaterThan(T.maxLateralSpeed);
    expect(max).toBeLessThanOrEqual(T.dashDistance + 1e-9);
    expect(s.x).toBeCloseTo(T.dashDistance, 9);
  });

  it('[REQ-SLED-21] 急旋回中は前進速度が少し下がり、最低速度は下回らない', () => {
    const plain = createSledState(T);
    const sharp = createSledState(T);
    plain.speed = sharp.speed = 40;
    moveTo(plain, 3, 20);
    moveTo(sharp, 3, 20, { steer: 0, flick: 0, sharp: 1 });
    expect(sharp.speed).toBeLessThan(plain.speed);
    expect(plain.speed - sharp.speed).toBeLessThan(5);
    const slow = createSledState(T);
    slow.speed = T.minSpeed;
    moveTo(slow, 3, 30, { steer: 0, flick: 0, sharp: 1 });
    expect(slow.speed).toBeGreaterThanOrEqual(T.minSpeed);
  });

  it('[REQ-SLED-20] 急旋回の始まりと向きの変化で、sim が sharpTurn を出す', () => {
    const sim = makeSim([]);
    runSim(sim, 0.05, (i) => ({ steer: i === 0 ? 0.1 : 0, flick: 0, sharp: i < 2 ? 1 : 0 }));
    expect(eventTypes(sim).filter((t) => t === 'sharpTurn')).toHaveLength(1);
    expect(sim.events.find((e) => e.type === 'sharpTurn')).toMatchObject({ dir: 1 });
    sim.events.length = 0;
    runSim(sim, 0.05, (i) => ({ steer: 0, flick: 0, sharp: i === 0 ? -1 : 0 }));
    expect(sim.events.find((e) => e.type === 'sharpTurn')).toMatchObject({ dir: -1 });
    sim.events.length = 0;
    runSim(sim, 0.5, () => NO_INPUT);
    expect(eventTypes(sim)).not.toContain('sharpTurn');
  });
});
