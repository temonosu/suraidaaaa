import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { finalScore, rankOf } from '../../../../src/sim/scoring/finalScore.ts';

const STAGE = { parTime: 60, rank: { S: 12000, A: 8000, B: 4500 } };

describe('最終スコア', () => {
  it('[REQ-FLOW-05] 得点 + クリアボーナス + タイムボーナス', () => {
    const r = finalScore(5000, 55.5, STAGE, tuning.score);
    expect(r.clearBonus).toBe(1000);
    expect(r.timeBonus).toBe(450);
    expect(r.total).toBe(6450);
    expect(r.rank).toBe('B');
  });

  it('[REQ-FLOW-05] 基準タイムより遅いとタイムボーナスは 0', () => {
    expect(finalScore(0, 75, STAGE, tuning.score).timeBonus).toBe(0);
  });

  it('[REQ-FLOW-05] ランクの境界', () => {
    expect(rankOf(12000, STAGE.rank)).toBe('S');
    expect(rankOf(11999, STAGE.rank)).toBe('A');
    expect(rankOf(8000, STAGE.rank)).toBe('A');
    expect(rankOf(4500, STAGE.rank)).toBe('B');
    expect(rankOf(4499, STAGE.rank)).toBe('C');
  });
});
