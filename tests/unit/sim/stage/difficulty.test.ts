import { describe, expect, it } from 'vitest';
import stage1Raw from '../../../../src/data/stages/stage1.json';
import { tuning } from '../../../../src/config/tuning.ts';
import { applyDifficulty } from '../../../../src/sim/stage/difficulty.ts';
import { freeIntervals, generateStage } from '../../../../src/sim/stage/generateStage.ts';
import { parseStageDef } from '../../../../src/sim/stage/stageDef.ts';

const stage1 = parseStageDef(stage1Raw);
const T = tuning.difficulty;

describe('難易度', () => {
  it('[REQ-FLOW-12] ふつうはステージ定義をそのまま使う', () => {
    expect(applyDifficulty(stage1, 'normal', T)).toBe(stage1);
  });

  it('[REQ-FLOW-12] むずかしいは障害物を多く、間隔を短く、速くする。コース・シード・しきい値は同じ', () => {
    const hard = applyDifficulty(stage1, 'hard', T);
    const h = T.hard;
    expect(hard.id).toBe(stage1.id);
    expect(hard.seed).toBe(stage1.seed);
    expect(hard.course).toBe(stage1.course);
    expect(hard.length).toBe(stage1.length);
    expect(hard.rank).toEqual(stage1.rank);
    expect(hard.parTime).toBeCloseTo(stage1.parTime / h.cruiseSpeedScale);
    stage1.segments.forEach((seg, i) => {
      const hs = hard.segments[i];
      expect(hs).toBeDefined();
      if (!hs) return;
      expect(hs.cruiseSpeed).toBeCloseTo(seg.cruiseSpeed * h.cruiseSpeedScale);
      expect(hs.obstacleChance).toBeCloseTo(
        Math.min(1, seg.obstacleChance * h.obstacleChanceScale),
      );
      expect(hs.obstacleChance).toBeLessThanOrEqual(1);
      expect(hs.maxObstacles).toBe(seg.maxObstacles + h.maxObstaclesAdd);
      expect(hs.rowSpacing[0]).toBeCloseTo(seg.rowSpacing[0] * h.rowSpacingScale);
      expect(hs.rowSpacing[1]).toBeCloseTo(seg.rowSpacing[1] * h.rowSpacingScale);
    });
    // 元の定義は書き換えない
    expect(stage1.segments[0]?.cruiseSpeed).toBe(stage1Raw.segments[0]?.cruiseSpeed);
  });

  it('[REQ-FLOW-12] むずかしいは障害物が多く、どの列にも通り抜けられる隙間が残る', () => {
    const normal = generateStage(stage1, tuning);
    const hard = generateStage(applyDifficulty(stage1, 'hard', T), tuning);
    const obstacles = (g: typeof normal): number =>
      g.entities.filter((e) => e.kind === 'obstacle').length;
    expect(obstacles(hard)).toBeGreaterThan(obstacles(normal) * 1.2);
    const gapHalf = tuning.sled.halfWidth + tuning.stage.gapMargin;
    for (const row of hard.rows) {
      const free = freeIntervals(row.blocked, tuning.sled.roadHalfWidth, row.center);
      expect(Math.max(...free.map(([l, r]) => r - l))).toBeGreaterThanOrEqual(gapHalf * 2 - 1e-9);
    }
  });
});
