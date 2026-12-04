import { describe, expect, it } from 'vitest';
import { tuning, type SledTuning } from '../../../../src/config/tuning.ts';
import { createSledState, type SledState } from '../../../../src/sim/sled/sledState.ts';
import {
  applyCrash,
  lateralLimit,
  stepSled,
  type SledParams,
} from '../../../../src/sim/sled/sledPhysics.ts';
import { NO_INPUT, type InputFrame } from '../../../../src/sim/types.ts';

const DT = 1 / 60;
const T: SledTuning = { ...tuning.sled };
const P: SledParams = { cruiseSpeed: T.cruiseSpeed };

function run(s: SledState, seconds: number, input: InputFrame = NO_INPUT): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) stepSled(s, i === 0 ? input : NO_INPUT, DT, T, P);
}

describe('前進', () => {
  it('[REQ-SLED-01] 前進速度で距離が増える', () => {
    const s = createSledState(T);
    run(s, 1);
    expect(s.distance).toBeGreaterThan(T.startSpeed * 0.99);
  });

  it('[REQ-SLED-02] 速度は開始速度から巡航速度へ近づき、超えない', () => {
    const s = createSledState(T);
    let prev = s.speed;
    for (let i = 0; i < 60 * 40; i++) {
      stepSled(s, NO_INPUT, DT, T, P);
      expect(s.speed).toBeGreaterThanOrEqual(prev);
      expect(s.speed).toBeLessThanOrEqual(T.cruiseSpeed);
      prev = s.speed;
    }
    expect(s.speed).toBeGreaterThan(T.cruiseSpeed * 0.99);
  });

  it('[REQ-SLED-03] 衝突で減速し、その後また加速する。横の状態は変わらない', () => {
    const s = createSledState(T);
    run(s, 10, { steer: 0.2, flick: 0 });
    const before = { ...s };
    applyCrash(s, T);
    expect(s.speed).toBeCloseTo(before.speed * T.crashSpeedFactor);
    expect(s.x).toBe(before.x);
    expect(s.targetX).toBe(before.targetX);
    expect(s.vx).toBe(before.vx);
    const slowed = s.speed;
    run(s, 2);
    expect(s.speed).toBeGreaterThan(slowed);
  });

  it('[REQ-SLED-03] 衝突しても最低速度は下回らない', () => {
    const s = createSledState(T);
    s.speed = T.minSpeed + 1;
    applyCrash(s, T);
    expect(s.speed).toBe(T.minSpeed);
  });

  it('[REQ-SLED-03] 衝突の直後でも横移動の入力はそのまま効く', () => {
    const s = createSledState(T);
    applyCrash(s, T);
    run(s, 0.5, { steer: 0.1, flick: 0 });
    expect(s.x).toBeCloseTo(0.1 * T.steerGain, 2);
  });
});

describe('ステアリング', () => {
  it('[REQ-SLED-04] ドラッグ量に比例して目標横位置が動く', () => {
    const a = createSledState(T);
    const b = createSledState(T);
    stepSled(a, { steer: 0.1, flick: 0 }, DT, T, P);
    stepSled(b, { steer: 0.2, flick: 0 }, DT, T, P);
    expect(a.targetX).toBeCloseTo(0.1 * T.steerGain);
    expect(b.targetX).toBeCloseTo(2 * a.targetX);
    const c = createSledState(T);
    stepSled(c, { steer: -0.1, flick: 0 }, DT, T, P);
    expect(c.targetX).toBeCloseTo(-a.targetX);
  });

  it('[REQ-SLED-06] 瞬間移動せず、横速度は上限を超えない', () => {
    const s = createSledState(T);
    stepSled(s, { steer: 0.3, flick: 0 }, DT, T, P);
    expect(s.x).toBeLessThan(s.targetX);
    for (let i = 0; i < 120; i++) {
      stepSled(s, NO_INPUT, DT, T, P);
      expect(Math.abs(s.vx)).toBeLessThanOrEqual(T.maxLateralSpeed + 1e-9);
    }
    expect(s.x).toBeCloseTo(s.targetX, 3);
  });

  it('[REQ-SLED-07] 道幅の端で止まる', () => {
    const s = createSledState(T);
    run(s, 2, { steer: 5, flick: 0 });
    expect(s.x).toBeCloseTo(lateralLimit(T));
    expect(s.targetX).toBeCloseTo(lateralLimit(T));
  });

  it('[REQ-SLED-07] 端を超えて押した分は蓄積せず、逆向きの入力ですぐ戻り始める', () => {
    const s = createSledState(T);
    run(s, 1, { steer: 10, flick: 0 });
    stepSled(s, { steer: -0.05, flick: 0 }, DT, T, P);
    expect(s.targetX).toBeCloseTo(lateralLimit(T) - 0.05 * T.steerGain);
    run(s, 0.3);
    expect(s.x).toBeLessThan(lateralLimit(T));
  });

  it('[REQ-SLED-08] 指を離しても（入力がなくても）位置を保ち、中央に戻らない', () => {
    const s = createSledState(T);
    run(s, 1, { steer: 0.15, flick: 0 });
    const x = s.x;
    run(s, 3);
    expect(s.targetX).toBeCloseTo(0.15 * T.steerGain);
    expect(s.x).toBeCloseTo(x, 6);
  });
});

describe('横ダッシュ', () => {
  it('[REQ-SLED-11] フリックでダッシュ距離だけ素早く動く', () => {
    const s = createSledState(T);
    stepSled(s, { steer: 0, flick: 1 }, DT, T, P);
    expect(s.targetX).toBeCloseTo(T.dashDistance);
    expect(s.dashTime).toBeGreaterThan(0);
    run(s, T.dashDuration + 0.4);
    expect(s.x).toBeCloseTo(T.dashDistance, 2);
    expect(s.dashTime).toBe(0);
  });

  it('[REQ-SLED-11] ダッシュ中は横速度の上限が上がる', () => {
    const s = createSledState(T);
    let maxV = 0;
    stepSled(s, { steer: 0, flick: 1 }, DT, T, P);
    for (let i = 0; i < 10; i++) {
      stepSled(s, NO_INPUT, DT, T, P);
      maxV = Math.max(maxV, Math.abs(s.vx));
    }
    expect(maxV).toBeGreaterThan(T.maxLateralSpeed);
    expect(maxV).toBeLessThanOrEqual(T.dashMaxLateralSpeed + 1e-9);
  });

  it('[REQ-SLED-11] ダッシュの移動先も道幅の内側', () => {
    const s = createSledState(T);
    run(s, 1, { steer: 10, flick: 0 });
    stepSled(s, { steer: 0, flick: 1 }, DT, T, P);
    expect(s.targetX).toBeCloseTo(lateralLimit(T));
  });

  it('[REQ-SLED-13] ダッシュ中のドラッグは目標に加わり、逆フリックで向きが変わる', () => {
    const s = createSledState(T);
    stepSled(s, { steer: 0, flick: 1 }, DT, T, P);
    stepSled(s, { steer: 0.05, flick: 0 }, DT, T, P);
    expect(s.targetX).toBeCloseTo(T.dashDistance + 0.05 * T.steerGain);
    stepSled(s, { steer: 0, flick: -1 }, DT, T, P);
    expect(s.dashDir).toBe(-1);
    expect(s.targetX).toBeCloseTo(0.05 * T.steerGain);
  });
});

describe('決定性', () => {
  it('[REQ-SLED-18] 同じ入力列からは同じ結果になる', () => {
    const inputs: InputFrame[] = Array.from({ length: 600 }, (_, i) => ({
      steer: Math.sin(i * 0.37) * 0.02,
      flick: i % 97 === 0 ? 1 : i % 131 === 0 ? -1 : 0,
    }));
    const a = createSledState(T);
    const b = createSledState(T);
    for (const input of inputs) stepSled(a, input, DT, T, P);
    for (const input of inputs) stepSled(b, input, DT, T, P);
    expect(a).toEqual(b);
  });
});
