import type { FlowTuning } from '../config/tuning.ts';

/** 画面の状態（007 design） */
export type Phase = 'title' | 'countdown' | 'playing' | 'paused' | 'goal' | 'result';

export type FlowEvent =
  | { readonly type: 'swipe'; readonly dir: -1 | 1 }
  | { readonly type: 'tick'; readonly dt: number }
  | { readonly type: 'hidden' }
  | { readonly type: 'goal' };

export interface FlowState {
  readonly phase: Phase;
  /** そのフェーズに入ってからの時間（s） */
  readonly timer: number;
  /** 一時停止からの再開先 */
  readonly resumeTo: 'countdown' | 'playing' | null;
}

export const INITIAL_FLOW: FlowState = { phase: 'title', timer: 0, resumeTo: null };

const enter = (phase: Phase): FlowState => ({ phase, timer: 0, resumeTo: null });

/**
 * 状態とイベントから次の状態を返す（純粋関数。REQ-FLOW-01, 02, 04, 07, 09）。
 * 状態が変わらないときは、同じオブジェクトを返す（tick の時間は進める）。
 */
export function nextFlow(s: FlowState, e: FlowEvent, t: FlowTuning): FlowState {
  switch (s.phase) {
    case 'title':
      if (e.type === 'swipe') return enter('countdown');
      break;
    case 'countdown':
      if (e.type === 'hidden') return { phase: 'paused', timer: 0, resumeTo: 'countdown' };
      if (e.type === 'tick') {
        const timer = s.timer + e.dt;
        return timer >= t.countdown ? enter('playing') : { ...s, timer };
      }
      break;
    case 'playing':
      if (e.type === 'hidden') return { phase: 'paused', timer: 0, resumeTo: 'playing' };
      if (e.type === 'goal') return enter('goal');
      if (e.type === 'tick') return { ...s, timer: s.timer + e.dt };
      break;
    case 'paused':
      if (e.type === 'swipe' && s.resumeTo) return enter(s.resumeTo);
      break;
    case 'goal':
      if (e.type === 'tick') {
        const timer = s.timer + e.dt;
        return timer >= t.goalDuration ? enter('result') : { ...s, timer };
      }
      break;
    case 'result':
      if (e.type === 'swipe') return enter(e.dir > 0 ? 'countdown' : 'title');
      break;
  }
  return s;
}
