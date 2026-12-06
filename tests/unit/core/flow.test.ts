import { describe, expect, it } from 'vitest';
import { tuning } from '../../../src/config/tuning.ts';
import { INITIAL_FLOW, nextFlow, type FlowEvent, type FlowState } from '../../../src/core/flow.ts';

const T = tuning.flow;
const run = (s: FlowState, ...events: FlowEvent[]): FlowState =>
  events.reduce((acc, e) => nextFlow(acc, e, T), s);
const ticks = (seconds: number, dt = 1 / 60): FlowEvent[] =>
  Array.from({ length: Math.round(seconds / dt) }, () => ({ type: 'tick', dt }));

describe('画面の流れ', () => {
  it('[REQ-FLOW-01] タイトルでは「始める」のボタンでカウントダウン。スワイプや時間では進まない', () => {
    expect(run(INITIAL_FLOW, ...ticks(10)).phase).toBe('title');
    expect(run(INITIAL_FLOW, { type: 'swipe', dir: -1 }, { type: 'swipe', dir: 1 }).phase).toBe(
      'title',
    );
    expect(run(INITIAL_FLOW, { type: 'press', action: 'start' }).phase).toBe('countdown');
  });

  it('[REQ-FLOW-10] ボタンは、そのボタンを出している画面でだけ効く', () => {
    const playing: FlowState = { phase: 'playing', timer: 3, resumeTo: null };
    for (const action of ['start', 'retry', 'title', 'resume'] as const) {
      expect(run(playing, { type: 'press', action })).toBe(playing);
    }
    expect(run(INITIAL_FLOW, { type: 'press', action: 'retry' }).phase).toBe('title');
    const result: FlowState = { phase: 'result', timer: 0, resumeTo: null };
    expect(run(result, { type: 'press', action: 'start' }).phase).toBe('result');
    expect(run(result, { type: 'press', action: 'resume' }).phase).toBe('result');
  });

  it('[REQ-FLOW-02] カウントダウンは 3 秒で playing になる。スワイプでは早まらない', () => {
    const cd = run(INITIAL_FLOW, { type: 'press', action: 'start' });
    const almost = run(cd, ...ticks(T.countdown - 0.1), { type: 'swipe', dir: 1 });
    expect(almost.phase).toBe('countdown');
    expect(run(almost, ...ticks(0.2)).phase).toBe('playing');
  });

  it('[REQ-FLOW-04] ゴールで goal になり、演出のあと result になる', () => {
    const playing: FlowState = { phase: 'playing', timer: 0, resumeTo: null };
    const goal = run(playing, { type: 'goal' });
    expect(goal.phase).toBe('goal');
    expect(run(goal, { type: 'swipe', dir: 1 }).phase).toBe('goal');
    expect(run(goal, ...ticks(T.goalDuration + 0.05)).phase).toBe('result');
  });

  it('[REQ-FLOW-07] リザルトで「リトライ」か右スワイプはリトライ、「タイトルへ」か左スワイプはタイトル', () => {
    const result: FlowState = { phase: 'result', timer: 0, resumeTo: null };
    expect(run(result, ...ticks(5)).phase).toBe('result');
    expect(run(result, { type: 'swipe', dir: 1 }).phase).toBe('countdown');
    expect(run(result, { type: 'swipe', dir: -1 }).phase).toBe('title');
    expect(run(result, { type: 'press', action: 'retry' }).phase).toBe('countdown');
    expect(run(result, { type: 'press', action: 'title' }).phase).toBe('title');
  });

  it('[REQ-FLOW-09] 非表示で一時停止し、スワイプか「再開」で元のフェーズに戻る', () => {
    const playing: FlowState = { phase: 'playing', timer: 12, resumeTo: null };
    const paused = run(playing, { type: 'hidden' });
    expect(paused).toMatchObject({ phase: 'paused', resumeTo: 'playing' });
    expect(run(paused, ...ticks(5)).phase).toBe('paused');
    expect(run(paused, { type: 'swipe', dir: -1 }).phase).toBe('playing');

    const countdown: FlowState = { phase: 'countdown', timer: 1, resumeTo: null };
    const pausedCd = run(countdown, { type: 'hidden' });
    expect(pausedCd.resumeTo).toBe('countdown');
    expect(run(pausedCd, { type: 'swipe', dir: 1 }).phase).toBe('countdown');
    expect(run(paused, { type: 'press', action: 'resume' }).phase).toBe('playing');
  });

  it('[REQ-FLOW-09] タイトルやリザルトでは、非表示になっても一時停止しない', () => {
    expect(run(INITIAL_FLOW, { type: 'hidden' }).phase).toBe('title');
    const result: FlowState = { phase: 'result', timer: 0, resumeTo: null };
    expect(run(result, { type: 'hidden' }).phase).toBe('result');
  });
});
