import { describe, expect, it } from 'vitest';
import { advance } from '../../../src/core/fixedStepper.ts';

const STEP = 1 / 60;

describe('advance（固定ステップ）', () => {
  it('ちょうど1ステップ分の経過で1回進む', () => {
    const r = advance(0, STEP, STEP, 0.25);
    expect(r.steps).toBe(1);
    expect(r.accumulator).toBeCloseTo(0, 9);
  });

  it('端数は次のフレームに持ち越し、alpha で補間係数を返す', () => {
    const r1 = advance(0, STEP * 1.5, STEP, 0.25);
    expect(r1.steps).toBe(1);
    expect(r1.alpha).toBeCloseTo(0.5, 6);
    const r2 = advance(r1.accumulator, STEP * 0.5, STEP, 0.25);
    expect(r2.steps).toBe(1);
    expect(r2.alpha).toBeCloseTo(0, 6);
  });

  it('120Hz の端末でも、合計のステップ数は 60Hz と同じになる', () => {
    let acc = 0;
    let steps = 0;
    for (let i = 0; i < 120; i++) {
      const r = advance(acc, 1 / 120, STEP, 0.25);
      acc = r.accumulator;
      steps += r.steps;
    }
    expect(steps).toBe(60);
  });

  it('長い処理落ちは maxFrameDt で切り詰める', () => {
    const r = advance(0, 5, STEP, 0.25);
    expect(r.steps).toBe(15);
  });

  it('負の経過時間は 0 として扱う', () => {
    expect(advance(0, -1, STEP, 0.25).steps).toBe(0);
  });

  it('step が 0 以下ならエラー', () => {
    expect(() => advance(0, 1, 0, 0.25)).toThrow();
  });
});
