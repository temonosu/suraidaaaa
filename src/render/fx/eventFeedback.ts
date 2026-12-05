import type { GameEvent } from '../../sim/game/events.ts';

/** イベントに応じた演出（REQ-FEEL-10）。three・DOM に依存しない */
export interface Feedback {
  /** 画面に出す文字。null なら出さない */
  readonly text: string | null;
  /** Popups の CSS クラス */
  readonly className: string;
  /** カメラの揺れ（003 の trauma に足す量） */
  readonly trauma: number;
  /** 振動の長さ（ms）。0 なら振動しない */
  readonly vibrateMs: number;
}

const NONE: Feedback = { text: null, className: '', trauma: 0, vibrateMs: 0 };

/** 006 design の対応表 */
export function eventFeedback(ev: GameEvent): Feedback {
  switch (ev.type) {
    case 'crash':
      return { text: 'CRASH', className: 'pop-crash', trauma: 0.7, vibrateMs: 60 };
    case 'nearMiss':
      return { text: `NICE! +${ev.points}`, className: 'pop-nice', trauma: 0.15, vibrateMs: 0 };
    case 'smash':
    case 'rivalSmash':
      return { text: `SMASH! +${ev.points}`, className: 'pop-smash', trauma: 0.3, vibrateMs: 0 };
    case 'rivalBump':
      return { text: null, className: '', trauma: 0.25, vibrateMs: 25 };
    case 'boost':
      return { text: 'BOOST!!', className: 'pop-boost', trauma: 0.45, vibrateMs: 30 };
    case 'jump':
      return { ...NONE, trauma: 0.1 };
    case 'hop':
      return { ...NONE, trauma: 0.06 };
    case 'trick':
      return {
        text: `TRICK ×${ev.turns} +${ev.points}`,
        className: 'pop-trick',
        trauma: 0.35,
        vibrateMs: 0,
      };
    case 'boostPad':
      return { text: 'DASH!', className: 'pop-dash', trauma: 0.2, vibrateMs: 0 };
    case 'scrape':
      return { ...NONE, trauma: 0.12 };
    case 'surge':
      // 一気の加速（REQ-FEEL-14）。視野角は GameView が広げる
      return { ...NONE, trauma: 0.2 };
    case 'pickup':
    case 'land':
    case 'boostEnd':
    case 'goal':
    case 'sharpTurn':
      // 急旋回の見た目はソリの振り出しと雪煙で表す（002 REQ-SLED-22）
      return NONE;
  }
}
