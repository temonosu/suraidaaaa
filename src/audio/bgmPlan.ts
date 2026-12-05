import type { AudioTuning } from '../config/tuning.ts';
import type { Phase } from '../core/flow.ts';

/** 画面に入ったときの BGM の流し方（008 design。純粋） */
export interface BgmStep {
  /** 流すか（false ならフェードアウトして止める） */
  readonly play: boolean;
  /** 頭から流すか */
  readonly restart: boolean;
  /** 音量の段階 */
  readonly level: 'full' | 'duck' | 'off';
  /** 音量を変える時間（s） */
  readonly fade: number;
}

/** 画面ごとの BGM の流し方（REQ-AUDIO-02, REQ-AUDIO-03） */
export function bgmPlan(phase: Phase, prev: Phase, t: AudioTuning): BgmStep {
  switch (phase) {
    case 'countdown':
      // タイトルからの開始とリトライは頭から。一時停止からの再開は続きから
      return {
        play: true,
        restart: prev === 'title' || prev === 'result',
        level: 'full',
        fade: t.fadeIn,
      };
    case 'playing':
    case 'goal':
      return { play: true, restart: false, level: 'full', fade: t.fadeIn };
    case 'result':
      return { play: true, restart: false, level: 'duck', fade: t.duckTime };
    case 'paused':
      return { play: false, restart: false, level: 'off', fade: t.pauseFade };
    case 'title':
      return { play: false, restart: false, level: 'off', fade: t.fadeOut };
  }
}

/** 段階ごとの音量（0..1） */
export function bgmLevel(level: BgmStep['level'], t: AudioTuning): number {
  if (level === 'off') return 0;
  return level === 'duck' ? t.bgmVolume * t.resultRatio : t.bgmVolume;
}
