import { describe, expect, it } from 'vitest';
import { PRESS_SLOP, PressTracker } from '../../../src/ui/tapButton.ts';

const rect = { left: 100, top: 500, right: 300, bottom: 560 };
const p = (pointerId: number, clientX: number, clientY: number) => ({
  pointerId,
  clientX,
  clientY,
});

describe('すぐ反応するボタン', () => {
  it('[REQ-FLOW-10] 押して、ボタンの上で離したら押したことになる（click を待たない）', () => {
    const t = new PressTracker(() => rect);
    t.down(p(1, 150, 520));
    expect(t.up(p(1, 152, 522))).toBe(true);
  });

  it('[REQ-FLOW-10] 指が少し動いて、ボタンの少し外で離しても押せる', () => {
    const t = new PressTracker(() => rect);
    t.down(p(1, 290, 550));
    expect(t.up(p(1, 300 + PRESS_SLOP - 1, 560 + PRESS_SLOP - 1))).toBe(true);
  });

  it('[REQ-FLOW-10] ボタンから大きく離れて離したり、押していない指で離したりしても押さない', () => {
    const t = new PressTracker(() => rect);
    t.down(p(1, 150, 520));
    expect(t.up(p(1, 150, 520 - 200))).toBe(false);
    expect(t.up(p(2, 150, 520))).toBe(false);
    t.down(p(3, 150, 520));
    expect(t.up(p(4, 150, 520))).toBe(false);
    t.cancel(p(3, 150, 520));
    expect(t.up(p(3, 150, 520))).toBe(false);
  });
});
