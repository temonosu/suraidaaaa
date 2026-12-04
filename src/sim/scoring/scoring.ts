import type { ScoreTuning } from '../../config/tuning.ts';

/** プレイ中の得点と内訳（006 design） */
export interface ScoreState {
  points: number;
  combo: number;
  /** コンボが切れるまでの残り時間（s） */
  comboTimer: number;
  maxCombo: number;
  coins: number;
  fuels: number;
  nearMisses: number;
  tricks: number;
  smashes: number;
  crashes: number;
}

export function createScoreState(): ScoreState {
  return {
    points: 0,
    combo: 0,
    comboTimer: 0,
    maxCombo: 0,
    coins: 0,
    fuels: 0,
    nearMisses: 0,
    tricks: 0,
    smashes: 0,
    crashes: 0,
  };
}

/** コンボ数に応じた得点倍率（REQ-FEEL-03）。初期値では 1.0〜3.0 */
export function comboMultiplier(combo: number, t: ScoreTuning): number {
  return 1 + Math.min(Math.floor(combo / t.comboStep), t.comboMaxSteps) * t.comboStepBonus;
}

/**
 * 得点を加え、コンボを1増やす（REQ-FEEL-03）。
 * 倍率は、加える前のコンボ数で決める。加えた得点を返す。
 */
export function addComboScore(s: ScoreState, base: number, t: ScoreTuning): number {
  const gained = Math.round(base * comboMultiplier(s.combo, t));
  s.points += gained;
  s.combo += 1;
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  s.comboTimer = t.comboTimeout;
  return gained;
}

/** コンボを切る（衝突、時間切れ） */
export function breakCombo(s: ScoreState): void {
  s.combo = 0;
  s.comboTimer = 0;
}

/** コンボの継続時間を減らし、切れたら 0 にする */
export function tickCombo(s: ScoreState, dt: number): void {
  if (s.combo === 0) return;
  s.comboTimer -= dt;
  if (s.comboTimer <= 0) breakCombo(s);
}

/** 回転角から回転数（半回転以上で切り上げ。最低 1） */
export function trickTurns(spin: number): number {
  return Math.max(1, Math.round(Math.abs(spin) / (Math.PI * 2)));
}

/** トリックの基本得点（倍率を掛ける前） */
export function trickBase(spin: number, t: ScoreTuning): number {
  return t.trickBase * trickTurns(spin);
}
