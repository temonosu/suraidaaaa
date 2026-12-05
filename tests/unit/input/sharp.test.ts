import { describe, expect, it } from 'vitest';
import { tuning } from '../../../src/config/tuning.ts';
import { detectSharp, fingerVelocity } from '../../../src/input/flick.ts';
import { SwipeInput, type PointerTarget } from '../../../src/input/SwipeInput.ts';

const FT = { ...tuning.input };

class FakeTarget extends EventTarget implements PointerTarget {
  clientWidth: number;
  constructor(width: number) {
    super();
    this.clientWidth = width;
  }
  setPointerCapture(): void {}
}

function pointer(target: EventTarget, type: string, x: number, t: number): void {
  const e = new Event(type);
  Object.defineProperties(e, {
    pointerId: { value: 1 },
    clientX: { value: x },
    clientY: { value: 0 },
    timeStamp: { value: t },
  });
  target.dispatchEvent(e);
}

/** 画面幅 400px で、x0 から 1 フレーム（16ms）ごとに dx ずつ動かす */
function drag(input: SwipeInput, target: FakeTarget, x0: number, dx: number, frames: number): void {
  pointer(target, 'pointerdown', x0, 0);
  for (let i = 1; i <= frames; i++) pointer(target, 'pointermove', x0 + dx * i, i * 16);
  void input;
}

describe('急旋回の入力（002）', () => {
  it('[REQ-SLED-20] 指の速さ（画面幅/秒）を、直近の窓で求める', () => {
    const samples = [
      { t: 0, x: 0.1 },
      { t: 40, x: 0.2 },
      { t: 80, x: 0.3 },
    ];
    expect(fingerVelocity(samples, 80, 80)).toBeCloseTo(2.5);
    expect(fingerVelocity(samples.slice(0, 1), 80, 80)).toBe(0);
    expect(detectSharp(samples, 80, { ...FT, sharpMinSpeed: 2 })).toBe(1);
    expect(detectSharp(samples, 80, { ...FT, sharpMinSpeed: 3 })).toBe(0);
  });

  it('[REQ-SLED-20] ドラッグ中に指を速く動かすと、その向きの急旋回になる', () => {
    const target = new FakeTarget(400);
    const input = new SwipeInput(target, FT);
    input.setEnabled(true);
    // 1 フレーム 16px（画面幅の 4%）＝ 2.5 画面幅/秒
    drag(input, target, 300, -16, 6);
    const frame = input.drain();
    expect(frame.sharp).toBe(-1);
    expect(frame.steer).toBeLessThan(0);
    expect(input.drain().sharp).toBe(0);
  });

  it('[REQ-SLED-12] ゆっくりのドラッグでは急旋回にならない', () => {
    const target = new FakeTarget(400);
    const input = new SwipeInput(target, FT);
    input.setEnabled(true);
    // 1 フレーム 4px ＝ 0.625 画面幅/秒
    drag(input, target, 100, 4, 20);
    const frame = input.drain();
    expect(frame.sharp).toBe(0);
    expect(frame.steer).toBeGreaterThan(0);
  });

  it('[REQ-SLED-16] 無効の間は急旋回も捨てる', () => {
    const target = new FakeTarget(400);
    const input = new SwipeInput(target, FT);
    input.setEnabled(false);
    drag(input, target, 100, 16, 6);
    expect(input.drain().sharp).toBe(0);
  });

  it('[REQ-SLED-20] 急旋回のしきい値は、指を離したときのフリックより低い', () => {
    expect(FT.sharpMinSpeed).toBeLessThanOrEqual(FT.flickMinSpeed);
    expect(FT.sharpMinSpeed).toBeGreaterThan(1);
  });
});
