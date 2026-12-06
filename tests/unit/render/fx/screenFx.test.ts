import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { eventFeedback } from '../../../../src/render/fx/eventFeedback.ts';
import {
  createScreenFxState,
  edgeMask,
  handleScreenFxEvent,
  nearMissSide,
  screenFxLevels,
  stepScreenFx,
  surgeSustain,
} from '../../../../src/render/fx/screenFxState.ts';
import { createEntity } from '../../../../src/sim/stage/entity.ts';

const t = tuning.vfx;
const entities = [
  createEntity(0, 'obstacle', 'obs.traffic-cone', 1.2, 50),
  createEntity(1, 'obstacle', 'obs.traffic-cone', -1.2, 80),
];

describe('画面効果の強さ', () => {
  it('[REQ-FEEL-11] ニアミスでデータモッシュと光の閃きが最大になり、実時間で 0 へ戻る', () => {
    const s = createScreenFxState();
    expect(screenFxLevels(s, t).active).toBe(false);
    handleScreenFxEvent(s, { type: 'nearMiss', entityId: 0, points: 200 }, entities, 0, t);
    const start = screenFxLevels(s, t);
    expect(start.mosh).toBeCloseTo(1);
    expect(start.flash).toBeCloseTo(1);
    expect(start.riso).toBe(0);
    expect(start.active).toBe(true);
    let prev = start;
    for (let i = 0; i < 10; i++) {
      stepScreenFx(s, 0.03, t);
      const now = screenFxLevels(s, t);
      expect(now.mosh).toBeLessThanOrEqual(prev.mosh);
      expect(now.flash).toBeLessThanOrEqual(prev.flash);
      prev = now;
    }
    stepScreenFx(s, Math.max(t.nearMissDuration, t.flashDuration), t);
    expect(screenFxLevels(s, t).active).toBe(false);
  });

  it('[REQ-FEEL-11] ひと伸びが終わるまで弱めの効果が途切れずに続き、ひと伸びが収まると消える', () => {
    const feel = tuning.feel;
    const s = createScreenFxState();
    handleScreenFxEvent(s, { type: 'nearMiss', entityId: 0, points: 200 }, entities, 0, t);
    const dt = 1 / 60;
    // ひと伸びを待っている間：強い効果が薄れても、弱めの効果（surgeFxLevel）より下がらない
    const wait = { surgeTimer: 1, surgeHold: 0, surgeSpeed: 0 };
    let minDuring = 1;
    for (let time = 0; time < Math.max(t.nearMissDuration, t.flashDuration); time += dt) {
      stepScreenFx(s, dt, t, surgeSustain(wait, feel.surgeSpeed));
      const lv = screenFxLevels(s, t);
      if (time > 0.3) minDuring = Math.min(minDuring, lv.mosh, lv.flash);
    }
    expect(minDuring).toBeGreaterThan(t.surgeFxLevel * 0.95);
    // 強い効果が終わったあと、ひと伸びを保っている間も弱めの効果のまま（強くはならない）
    const hold = { surgeTimer: 0, surgeHold: 0.2, surgeSpeed: feel.surgeSpeed };
    stepScreenFx(s, dt, t, surgeSustain(hold, feel.surgeSpeed));
    const held = screenFxLevels(s, t);
    expect(held.active).toBe(true);
    expect(held.mosh).toBeCloseTo(t.surgeFxLevel, 2);
    expect(held.flash).toBeCloseTo(t.surgeFxLevel, 2);
    // 上乗せが半分に減ると、弱めの効果もおよそ半分へ
    const back = { surgeTimer: 0, surgeHold: 0, surgeSpeed: feel.surgeSpeed / 2 };
    for (let i = 0; i < 60; i++) stepScreenFx(s, dt, t, surgeSustain(back, feel.surgeSpeed));
    expect(screenFxLevels(s, t).mosh).toBeCloseTo(t.surgeFxLevel / 2, 2);
    // ひと伸びが終わる（または衝突で消える）と、なめらかに消える
    const done = { surgeTimer: 0, surgeHold: 0, surgeSpeed: 0 };
    stepScreenFx(s, dt, t, surgeSustain(done, feel.surgeSpeed));
    expect(screenFxLevels(s, t).mosh).toBeGreaterThan(0);
    for (let i = 0; i < 120; i++) stepScreenFx(s, dt, t, surgeSustain(done, feel.surgeSpeed));
    expect(screenFxLevels(s, t).active).toBe(false);
  });

  it('[REQ-FEEL-11] かすめた障害物の側に光を出す', () => {
    expect(nearMissSide(1.2, 0)).toBe(1);
    expect(nearMissSide(-1.2, 0)).toBe(-1);
    const s = createScreenFxState();
    handleScreenFxEvent(s, { type: 'nearMiss', entityId: 1, points: 200 }, entities, 0, t);
    expect(s.side).toBe(-1);
    handleScreenFxEvent(s, { type: 'nearMiss', entityId: 0, points: 200 }, entities, 0, t);
    expect(s.side).toBe(1);
  });

  it('[REQ-FEEL-12] 衝突でリソグラフとピクセルソートが出て、ソートが先に消え、最後は 0 になる', () => {
    const s = createScreenFxState();
    handleScreenFxEvent(s, { type: 'crash', entityId: 0, speedBefore: 40 }, entities, 0, t);
    const start = screenFxLevels(s, t);
    expect(start.riso).toBeCloseTo(t.crashStrength);
    expect(start.sort).toBeCloseTo(t.crashStrength);
    // 元の映像を残す（全部を置き換えない）
    expect(start.riso).toBeLessThan(1);
    expect(start.mosh).toBe(0);
    stepScreenFx(s, t.crashDuration * 0.5, t);
    const mid = screenFxLevels(s, t);
    expect(mid.riso).toBeGreaterThan(mid.sort);
    stepScreenFx(s, t.crashDuration, t);
    expect(screenFxLevels(s, t).active).toBe(false);
  });

  it('[REQ-FEEL-11] [REQ-FEEL-12] 対象でないイベントでは効果を出さない', () => {
    const s = createScreenFxState();
    handleScreenFxEvent(
      s,
      { type: 'smash', entityId: 0, speedBefore: 40, points: 100 },
      entities,
      0,
      t,
    );
    handleScreenFxEvent(s, { type: 'scrape', side: 1, push: 1 }, entities, 0, t);
    expect(screenFxLevels(s, t).active).toBe(false);
  });

  it('[REQ-FEEL-13] 道の端は軽い揺れだけで、文字と振動はない', () => {
    expect(eventFeedback({ type: 'scrape', side: 1, push: 1 })).toEqual({
      text: null,
      className: '',
      trauma: 0.12,
      vibrateMs: 0,
    });
  });

  it('[REQ-FEEL-14] ひと伸び（surge）は軽い揺れだけで、文字と振動はなく、画面効果も出さない', () => {
    expect(eventFeedback({ type: 'surge' })).toEqual({
      text: null,
      className: '',
      trauma: 0.2,
      vibrateMs: 0,
    });
    const s = createScreenFxState();
    handleScreenFxEvent(s, { type: 'surge' }, [], 0, t);
    expect(screenFxLevels(s, t).active).toBe(false);
  });

  it('[REQ-FEEL-11] [REQ-FEEL-12] 効果は画面の端ほど強く、中央ほど弱い', () => {
    expect(edgeMask(0.5, 0.5, t)).toBeCloseTo(t.centerStrength);
    for (const [u, v] of [
      [0, 0.5],
      [1, 0.5],
      [0.5, 0],
      [0.5, 1],
      [0, 0],
      [1, 1],
    ] as const) {
      expect(edgeMask(u, v, t)).toBeCloseTo(1);
    }
    // 中央から外へ向かって弱まらない
    let prev = 0;
    for (let i = 0; i <= 20; i++) {
      const m = edgeMask(0.5 + i * 0.025, 0.5, t);
      expect(m).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = m;
    }
  });
});
