import { describe, expect, it } from 'vitest';
import stage1Raw from '../../../../src/data/stages/stage1.json';
import { tuning } from '../../../../src/config/tuning.ts';
import { GameSim } from '../../../../src/sim/game/GameSim.ts';
import type { CourseDef } from '../../../../src/sim/stage/course.ts';
import { generateStage } from '../../../../src/sim/stage/generateStage.ts';
import { parseStageDef, type StageDef } from '../../../../src/sim/stage/stageDef.ts';
import { NO_INPUT } from '../../../../src/sim/types.ts';
import { DT, FLAT_STAGE, cloneTuning, run } from './helpers.ts';

function simOn(course: CourseDef, speed = 40): GameSim {
  const stage: StageDef = { ...FLAT_STAGE, course };
  const sim = new GameSim(stage, cloneTuning(), []);
  sim.sled.speed = speed;
  sim.sled.distance = 90;
  return sim;
}

/** 距離 s に着くまで進める */
function runTo(sim: GameSim, s: number): void {
  while (sim.sled.distance < s) sim.step(NO_INPUT, DT);
}

describe('坂による速さの変化', () => {
  const DOWN: CourseDef = { curves: [], slopes: [{ from: 100, to: 400, rise: -24 }] };
  const UP: CourseDef = { curves: [], slopes: [{ from: 100, to: 400, rise: 24 }] };

  it('[REQ-COURSE-03] 下り坂では巡航速度を超えて加速する', () => {
    const sim = simOn(DOWN);
    runTo(sim, 300);
    expect(sim.grade()).toBeLessThan(0);
    expect(sim.sled.speed).toBeGreaterThan(40 + 3);
  });

  it('[REQ-COURSE-03] 上り坂では減速し、最低速度は下回らない', () => {
    const sim = simOn(UP);
    runTo(sim, 300);
    expect(sim.sled.speed).toBeLessThan(40 - 3);
    const steep = simOn(UP, tuning.sled.minSpeed);
    runTo(steep, 300);
    expect(steep.sled.speed).toBeGreaterThanOrEqual(tuning.sled.minSpeed - 1e-9);
  });

  it('[REQ-COURSE-03] 平らに戻ると巡航速度へ戻る', () => {
    const sim = simOn(DOWN);
    runTo(sim, 400);
    const fast = sim.sled.speed;
    run(sim, 30);
    expect(fast).toBeGreaterThan(41);
    expect(sim.sled.speed).toBeLessThan(40.5);
  });

  it('[REQ-COURSE-03] 坂があっても、同じ入力なら同じ結果になる', () => {
    const play = (): string => {
      const sim = simOn(DOWN);
      run(sim, 6, (i) => ({ steer: Math.sin(i / 25) * 0.01, flick: i === 90 ? 1 : 0 }));
      return JSON.stringify(sim.sled);
    };
    expect(play()).toBe(play());
  });
});

describe('カーブは見た目だけ', () => {
  it('[REQ-COURSE-04] カーブの有無で、同じ入力に対するソリの状態・得点・衝突が同じ', () => {
    const def = parseStageDef(stage1Raw);
    const straight: StageDef = { ...def, course: { curves: [], slopes: def.course.slopes } };
    const play = (stage: StageDef): string => {
      const sim = new GameSim(stage, cloneTuning(), generateStage(stage, tuning).entities);
      run(sim, 20, (i) => ({ steer: Math.sin(i / 40) * 0.02, flick: i % 300 === 0 ? 1 : 0 }));
      return JSON.stringify([sim.sled, sim.score, sim.entities.map((e) => e.hit)]);
    };
    expect(play(straight)).toBe(play(def));
  });
});
