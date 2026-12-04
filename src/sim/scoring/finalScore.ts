import type { ScoreTuning } from '../../config/tuning.ts';
import type { StageDef } from '../stage/stageDef.ts';

export type Rank = 'S' | 'A' | 'B' | 'C';

export interface FinalScore {
  readonly points: number;
  readonly clearBonus: number;
  readonly timeBonus: number;
  readonly total: number;
  readonly rank: Rank;
}

/** ランクを決める（REQ-FLOW-05） */
export function rankOf(total: number, rank: StageDef['rank']): Rank {
  if (total >= rank.S) return 'S';
  if (total >= rank.A) return 'A';
  if (total >= rank.B) return 'B';
  return 'C';
}

/** 最終スコア（REQ-FLOW-05） */
export function finalScore(
  points: number,
  time: number,
  stage: Pick<StageDef, 'parTime' | 'rank'>,
  t: ScoreTuning,
): FinalScore {
  const clearBonus = t.clearBonus;
  const timeBonus = Math.max(0, Math.round((stage.parTime - time) * t.timeBonusPerSecond));
  const total = points + clearBonus + timeBonus;
  return { points, clearBonus, timeBonus, total, rank: rankOf(total, stage.rank) };
}
