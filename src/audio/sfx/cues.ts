import type { AudioTuning } from '../../config/tuning.ts';
import type { GameEvent } from '../../sim/game/events.ts';
import type { Rank } from '../../sim/scoring/finalScore.ts';

/**
 * 一度だけ鳴る音（キュー）を、イベント・カウントダウン・ランクから決める（008 design。純粋）
 */

export type CueKind =
  | 'land'
  | 'crash'
  | 'smash'
  | 'scrape'
  | 'jump'
  | 'hop'
  | 'boost'
  | 'boostEnd'
  | 'zip'
  | 'carve'
  | 'coin'
  | 'fuel'
  | 'nearMiss'
  | 'trick'
  | 'count'
  | 'go'
  | 'goal'
  | 'rank';

export interface Cue {
  readonly kind: CueKind;
  /** 強さ（0..1。音量や重さに掛ける） */
  readonly gain: number;
  /** 左右（−1..1） */
  readonly pan: number;
  /** 高さの倍率（1 で基準） */
  readonly pitch: number;
  /** 種類ごとの追加の値（trick は回った数、rank は S=3 … C=0） */
  readonly n: number;
}

/** 上限を超えても鳴らすキュー（NFR-AUDIO-02） */
export const PRIORITY_CUES: ReadonlySet<CueKind> = new Set<CueKind>(['land', 'crash']);

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

function cue(kind: CueKind, gain = 1, pan = 0, pitch = 1, n = 0): Cue {
  return { kind, gain, pan, pitch, n };
}

/** イベントを読むときに使う、その時点の状況 */
export interface CueContext {
  /** 今のコンボ数 */
  readonly combo: number;
  /** ソリの横位置（m） */
  readonly sledX: number;
  /** イベントの物の横位置（m）。分からなければ null */
  entityX(entityId: number): number | null;
  /** 着地の強さ（0.25..1。浮いていた時間から） */
  readonly landStrength: number;
}

/** コインの音の高さ。コンボが続くほど半音ずつ上げ、上限で止める（REQ-AUDIO-10） */
export function coinPitch(combo: number, t: AudioTuning): number {
  const steps = clamp(Math.floor(combo), 0, Math.max(0, t.coinStepMax));
  return Math.pow(2, steps / 12);
}

/** sim のイベントに対応する音（REQ-AUDIO-07, 09, 10）。音がないイベントは null */
export function cueForEvent(ev: GameEvent, ctx: CueContext, t: AudioTuning): Cue | null {
  switch (ev.type) {
    case 'land':
      return cue('land', ctx.landStrength);
    case 'crash':
      return cue('crash', clamp(ev.speedBefore / 50, 0.4, 1));
    case 'smash':
    case 'rivalSmash':
      return cue('smash');
    case 'rivalBump':
      return cue('scrape', 0.85, 0.7 * ev.side);
    case 'scrape':
      return cue('scrape', clamp(ev.push / 0.5, 0.3, 1), 0.7 * ev.side);
    case 'jump':
      return cue('jump');
    case 'hop':
      return cue('hop', 0.5);
    case 'boost':
      return cue('boost');
    case 'boostEnd':
      return cue('boostEnd', 0.5);
    case 'boostPad':
      return cue('zip');
    case 'surge':
      return cue('zip', 0.6);
    case 'sharpTurn':
      // 急旋回で雪を削る（002 REQ-SLED-20）。曲がる向きから鳴らす
      return cue('carve', 0.8, 0.6 * ev.dir);
    case 'pickup':
      return ev.kind === 'coin' ? cue('coin', 1, 0, coinPitch(ctx.combo, t)) : cue('fuel');
    case 'nearMiss': {
      const x = ctx.entityX(ev.entityId);
      const side = ev.side ?? (x === null ? 0 : Math.sign(x - ctx.sledX));
      return cue('nearMiss', 1, 0.8 * side);
    }
    case 'trick':
      return cue('trick', 1, 0, 1, clamp(ev.turns, 1, 5));
    case 'goal':
      // ゴールの音は画面（goal）に入るときに鳴らす
      return null;
  }
}

/** カウントダウンの表示（'3'、'2'、'1'、'GO!'）の音（REQ-AUDIO-11） */
export function countdownCue(label: string): Cue | null {
  if (label === 'GO!') return cue('go');
  if (label === '3' || label === '2' || label === '1') return cue('count');
  return null;
}

/** ゴールの音（REQ-AUDIO-11） */
export function goalCue(): Cue {
  return cue('goal');
}

const RANK_LEVEL: Record<Rank, number> = { S: 3, A: 2, B: 1, C: 0 };

/** リザルトのランクの音（REQ-AUDIO-11）。n は S=3、A=2、B=1、C=0 */
export function rankCue(rank: Rank): Cue {
  return cue('rank', 1, 0, 1, RANK_LEVEL[rank]);
}
