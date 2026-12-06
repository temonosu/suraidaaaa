import type { DifficultyTuning } from '../../config/tuning.ts';
import type { StageDef } from './stageDef.ts';

/** 難易度（007 REQ-FLOW-12） */
export type Difficulty = 'normal' | 'hard';

export const DIFFICULTIES: readonly Difficulty[] = ['normal', 'hard'];

/**
 * 難易度に合わせたステージ定義を返す（純粋関数。REQ-FLOW-12）。
 * ふつうはそのまま。むずかしいは区間ごとに障害物を多く・列の間隔を短く・巡航速度を速くし、
 * 基準タイムを巡航速度の倍率で割る。ID・名前・シード・コース・ランクのしきい値は変えない
 */
export function applyDifficulty(stage: StageDef, d: Difficulty, t: DifficultyTuning): StageDef {
  if (d === 'normal') return stage;
  const h = t.hard;
  return {
    ...stage,
    parTime: stage.parTime / h.cruiseSpeedScale,
    segments: stage.segments.map((seg) => ({
      ...seg,
      cruiseSpeed: seg.cruiseSpeed * h.cruiseSpeedScale,
      rowSpacing: [seg.rowSpacing[0] * h.rowSpacingScale, seg.rowSpacing[1] * h.rowSpacingScale],
      obstacleChance: Math.min(1, seg.obstacleChance * h.obstacleChanceScale),
      maxObstacles: seg.maxObstacles + h.maxObstaclesAdd,
    })),
  };
}
