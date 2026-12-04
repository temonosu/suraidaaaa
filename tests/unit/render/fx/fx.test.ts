import { describe, expect, it } from 'vitest';
import { eventFeedback } from '../../../../src/render/fx/eventFeedback.ts';
import {
  flameLength,
  flameThrust,
  speedLineIntensity,
  sprayRate,
} from '../../../../src/render/fx/intensity.ts';
import { sledTilt } from '../../../../src/render/game/sledPose.ts';
import { tuning } from '../../../../src/config/tuning.ts';

describe('速度の演出', () => {
  it('[REQ-FEEL-09] 速度に対して単調に強くなり、ブーストでさらに強くなる', () => {
    const speeds = [10, 25, 35, 45, 55, 65, 90];
    const lines = speeds.map((s) => speedLineIntensity(s, false));
    const sprays = speeds.map((s) => sprayRate(s, false));
    const flames = speeds.map((s) => flameLength(flameThrust(s), 0));
    for (let i = 1; i < speeds.length; i++) {
      expect(lines[i]).toBeGreaterThanOrEqual(lines[i - 1] as number);
      expect(sprays[i]).toBeGreaterThanOrEqual(sprays[i - 1] as number);
      expect(flames[i]).toBeGreaterThanOrEqual(flames[i - 1] as number);
    }
    expect(lines.every((v) => v >= 0 && v <= 1)).toBe(true);
    expect(speedLineIntensity(45, true)).toBeGreaterThan(speedLineIntensity(45, false));
    expect(flameLength(flameThrust(45), 1)).toBeGreaterThan(flameLength(flameThrust(45), 0));
    // ブーストへの切り替えの途中も、炎は縮まずに伸びていく
    expect(flameLength(0.6, 0.5)).toBeGreaterThan(flameLength(0.6, 0));
    expect(flames.every((v) => v > 0)).toBe(true);
    expect(speeds.map(flameThrust).every((v) => v > 0 && v <= 1)).toBe(true);
  });

  it('[REQ-FEEL-09] 空中では雪しぶきを出さない', () => {
    expect(sprayRate(60, true)).toBe(0);
    expect(sprayRate(60, false)).toBeGreaterThan(0);
  });
});

describe('イベントの演出', () => {
  it('[REQ-FEEL-10] 対応表どおりの文字・揺れ・振動', () => {
    expect(eventFeedback({ type: 'crash', entityId: 0, speedBefore: 40 })).toMatchObject({
      text: 'CRASH',
      trauma: 0.7,
      vibrateMs: 60,
    });
    expect(eventFeedback({ type: 'nearMiss', entityId: 0, points: 200 })).toMatchObject({
      text: 'NICE! +200',
      trauma: 0.15,
      vibrateMs: 0,
    });
    expect(
      eventFeedback({ type: 'smash', entityId: 0, speedBefore: 50, points: 150 }),
    ).toMatchObject({ text: 'SMASH! +150', trauma: 0.3 });
    expect(eventFeedback({ type: 'boost' })).toMatchObject({
      text: 'BOOST!!',
      trauma: 0.45,
      vibrateMs: 30,
    });
    expect(eventFeedback({ type: 'jump', entityId: 0 })).toMatchObject({ text: null, trauma: 0.1 });
    expect(eventFeedback({ type: 'trick', turns: 2, points: 1000 })).toMatchObject({
      text: 'TRICK ×2 +1000',
      trauma: 0.35,
    });
    expect(eventFeedback({ type: 'boostPad', entityId: 0 })).toMatchObject({
      text: 'DASH!',
      trauma: 0.2,
    });
    expect(eventFeedback({ type: 'land' }).text).toBeNull();
  });
});

describe('ソリの傾き', () => {
  it('[REQ-SLED-19] 右へ動くと右へ傾いて右を向き、ロールは上限以内', () => {
    const r = sledTilt(10, tuning.sledView);
    expect(r.roll).toBeLessThan(0);
    expect(r.yaw).toBeLessThan(0);
    expect(Math.abs(sledTilt(1000, tuning.sledView).roll)).toBeLessThanOrEqual(
      tuning.sledView.maxRoll,
    );
    expect(sledTilt(0, tuning.sledView)).toEqual({ roll: -0, yaw: -0 });
  });
});
