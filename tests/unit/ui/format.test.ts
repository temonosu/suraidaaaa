import { describe, expect, it } from 'vitest';
import { countdownLabel, formatScore, formatTime, toKmh } from '../../../src/ui/format.ts';

describe('表示の書式', () => {
  it('[REQ-FLOW-03] タイム・速度・スコアの書式', () => {
    expect(formatTime(42.315)).toBe('00:42.31');
    expect(formatTime(75)).toBe('01:15.00');
    expect(toKmh(45)).toBe(162);
    expect(formatScore(12345)).toBe('12,345');
  });

  it('[REQ-FLOW-02] カウントダウンは 3, 2, 1, GO! の順', () => {
    expect([0, 1.1, 2.1, 2.8].map((t) => countdownLabel(t, 3))).toEqual(['3', '2', '1', 'GO!']);
  });
});
