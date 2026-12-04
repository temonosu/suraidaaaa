import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { GameSim } from '../../../../src/sim/game/GameSim.ts';
import { curvatureAt, gradeAt, type CourseDef } from '../../../../src/sim/stage/course.ts';
import type { StageDef } from '../../../../src/sim/stage/stageDef.ts';
import { NO_INPUT, type InputFrame } from '../../../../src/sim/types.ts';
import { DT, FLAT_STAGE, cloneTuning } from './helpers.ts';

/** 100m 上って 160m の所が頂上、220m まで下る短いうねり */
const CREST: CourseDef = {
  curves: [],
  slopes: [
    { from: 100, to: 160, rise: 5 },
    { from: 160, to: 220, rise: -5 },
  ],
};

function simOn(speed: number): GameSim {
  const stage: StageDef = {
    ...FLAT_STAGE,
    course: CREST,
    segments: FLAT_STAGE.segments.map((s) => ({ ...s, cruiseSpeed: speed })),
  };
  const sim = new GameSim(stage, cloneTuning(), []);
  sim.sled.speed = speed;
  sim.sled.distance = 60;
  return sim;
}

/** 距離 s まで進め、起きたイベントの種類を返す */
function runTo(sim: GameSim, s: number, input: (sim: GameSim) => InputFrame = () => NO_INPUT) {
  const types: string[] = [];
  let maxY = 0;
  let air = 0;
  while (sim.sled.distance < s) {
    sim.step(input(sim), DT);
    for (const e of sim.events) types.push(e.type);
    sim.events.length = 0;
    maxY = Math.max(maxY, sim.y);
    if (sim.airborne) air += DT;
  }
  return { types, maxY, air };
}

describe('坂の頂上で浮く', () => {
  it('[REQ-COURSE-09] 地面の曲がり具合は勾配の傾き', () => {
    for (const s of [105, 130, 159, 161, 190, 215]) {
      const h = 0.01;
      const numeric = (gradeAt(CREST, s + h) - gradeAt(CREST, s - h)) / (2 * h);
      expect(curvatureAt(CREST, s)).toBeCloseTo(numeric, 6);
    }
    // 頂上は上に凸（負）、谷は下に凸（正）
    expect(curvatureAt(CREST, 160.5)).toBeLessThan(0);
    expect(curvatureAt(CREST, 101)).toBeGreaterThan(0);
    expect(curvatureAt(CREST, 50)).toBe(0);
  });

  it('[REQ-COURSE-09] 速いと頂上で浮き、フリックせずに着地すればトリックにならない', () => {
    const sim = simOn(70);
    const { types, maxY, air } = runTo(sim, 260);
    expect(types.filter((t) => t === 'hop')).toHaveLength(1);
    expect(types).toContain('land');
    expect(types).not.toContain('trick');
    expect(maxY).toBeGreaterThan(0.1);
    expect(air).toBeGreaterThan(0.1);
    expect(sim.airborne).toBe(false);
    expect(sim.score.tricks).toBe(0);
  });

  it('[REQ-COURSE-09] 遅いと浮かない', () => {
    const sim = simOn(35);
    const { types } = runTo(sim, 260);
    expect(types).not.toContain('hop');
    expect(sim.y).toBe(0);
  });

  it('[REQ-COURSE-09] 速いほど高く浮く', () => {
    const lo = runTo(simOn(62), 260);
    const hi = runTo(simOn(80), 260);
    expect(lo.types).toContain('hop');
    expect(hi.maxY).toBeGreaterThan(lo.maxY);
  });

  it('[REQ-COURSE-09] 浮いている間にフリックするとスピンし、着地でトリックになる', () => {
    const sim = simOn(80);
    let flicked = false;
    const { types } = runTo(sim, 260, (s) => {
      if (s.airborne && !flicked) {
        flicked = true;
        return { steer: 0, flick: 1 };
      }
      return NO_INPUT;
    });
    expect(flicked).toBe(true);
    expect(types).toContain('trick');
    expect(sim.score.tricks).toBe(1);
  });

  it('[REQ-COURSE-09] 平らな道やジャンプ台の着地は、これまでどおり', () => {
    const t = cloneTuning();
    const sim = new GameSim(FLAT_STAGE, t, []);
    sim.sled.speed = 80;
    const { types } = runTo(sim, 300);
    expect(types).not.toContain('hop');
    expect(t.course.hopMinAccel).toBe(tuning.course.hopMinAccel);
  });
});
