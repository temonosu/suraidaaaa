import { describe, expect, it, vi } from 'vitest';
import { tuning } from '../../../src/config/tuning.ts';
import { detectFlick } from '../../../src/input/flick.ts';
import { SwipeInput, type PointerTarget } from '../../../src/input/SwipeInput.ts';

const FT = { ...tuning.input };

class FakeTarget extends EventTarget implements PointerTarget {
  clientWidth: number;
  captured: number[] = [];
  constructor(width: number) {
    super();
    this.clientWidth = width;
  }
  setPointerCapture(id: number): void {
    this.captured.push(id);
  }
}

function pointer(
  target: EventTarget,
  type: string,
  init: { id?: number; x: number; y?: number; t: number },
): void {
  const e = new Event(type) as Event & Record<string, number>;
  Object.defineProperties(e, {
    pointerId: { value: init.id ?? 1 },
    clientX: { value: init.x },
    clientY: { value: init.y ?? 0 },
    timeStamp: { value: init.t },
  });
  target.dispatchEvent(e);
}

function setup(width = 400) {
  const target = new FakeTarget(width);
  const input = new SwipeInput(target, FT);
  input.setEnabled(true);
  return { target, input };
}

describe('detectFlick', () => {
  it('[REQ-SLED-10] 離す直前の横速度がしきい値以上ならフリック', () => {
    const samples = [
      { t: 0, x: 0.2 },
      { t: 40, x: 0.3 },
      { t: 80, x: 0.45 },
    ];
    expect(detectFlick(samples, 80, FT)).toBe(1);
    const left = samples.map((s) => ({ t: s.t, x: 1 - s.x }));
    expect(detectFlick(left, 80, FT)).toBe(-1);
  });

  it('[REQ-SLED-12] ゆっくりしたドラッグではフリックにならない', () => {
    const samples = [
      { t: 0, x: 0.2 },
      { t: 40, x: 0.22 },
      { t: 80, x: 0.24 },
    ];
    expect(detectFlick(samples, 80, FT)).toBe(0);
  });

  it('[REQ-SLED-12] 速く動かしたあと止まってから離したらフリックにならない', () => {
    const samples = [
      { t: 0, x: 0.1 },
      { t: 50, x: 0.6 },
      { t: 300, x: 0.6 },
    ];
    expect(detectFlick(samples, 400, FT)).toBe(0);
  });
});

describe('SwipeInput', () => {
  it('[REQ-SLED-05] 移動量は画面幅で正規化される（画面幅が違っても同じ割合なら同じ値）', () => {
    const a = setup(400);
    pointer(a.target, 'pointerdown', { x: 100, t: 0 });
    pointer(a.target, 'pointermove', { x: 140, t: 200 });
    const b = setup(800);
    pointer(b.target, 'pointerdown', { x: 200, t: 0 });
    pointer(b.target, 'pointermove', { x: 280, t: 200 });
    expect(a.input.drain().steer).toBeCloseTo(0.1);
    expect(b.input.drain().steer).toBeCloseTo(0.1);
  });

  it('[NFR-SLED-01] 入力は次の drain で反映され、drain するとリセットされる', () => {
    const { target, input } = setup();
    pointer(target, 'pointerdown', { x: 100, t: 0 });
    pointer(target, 'pointermove', { x: 120, t: 16 });
    expect(input.drain().steer).toBeCloseTo(0.05);
    expect(input.drain().steer).toBe(0);
  });

  it('[REQ-SLED-09] 縦方向の移動はステア量に入らない', () => {
    const { target, input } = setup();
    pointer(target, 'pointerdown', { x: 100, y: 100, t: 0 });
    pointer(target, 'pointermove', { x: 100, y: 400, t: 100 });
    expect(input.drain().steer).toBe(0);
  });

  it('[REQ-SLED-14] 2本目の指は無視する', () => {
    const { target, input } = setup();
    pointer(target, 'pointerdown', { id: 1, x: 100, t: 0 });
    pointer(target, 'pointerdown', { id: 2, x: 300, t: 10 });
    pointer(target, 'pointermove', { id: 2, x: 0, t: 20 });
    pointer(target, 'pointermove', { id: 1, x: 140, t: 30 });
    expect(input.drain().steer).toBeCloseTo(0.1);
    expect(target.captured).toEqual([1]);
  });

  it('[REQ-SLED-15] マウス（pointerId が 1 のポインタ）も同じに扱う', () => {
    // Pointer Events ではマウスもタッチも同じイベントで届く。種類による分岐がないことを確かめる
    const { target, input } = setup();
    pointer(target, 'pointerdown', { id: 1, x: 200, t: 0 });
    pointer(target, 'pointermove', { id: 1, x: 160, t: 100 });
    expect(input.drain().steer).toBeCloseTo(-0.1);
  });

  it('[REQ-SLED-10] 速く弾いて離すとフリックになる', () => {
    const { target, input } = setup();
    pointer(target, 'pointerdown', { x: 100, t: 0 });
    pointer(target, 'pointermove', { x: 160, t: 30 });
    pointer(target, 'pointerup', { x: 250, t: 60 });
    expect(input.drain().flick).toBe(1);
  });

  it('[REQ-SLED-17] pointercancel では指を離したものとして扱い、フリックは判定しない', () => {
    const { target, input } = setup();
    pointer(target, 'pointerdown', { x: 100, t: 0 });
    pointer(target, 'pointermove', { x: 200, t: 30 });
    pointer(target, 'pointercancel', { x: 250, t: 60 });
    const frame = input.drain();
    expect(frame.flick).toBe(0);
    // 追跡は解除されているので、次の指を受け付ける
    pointer(target, 'pointerdown', { id: 5, x: 10, t: 100 });
    pointer(target, 'pointermove', { id: 5, x: 50, t: 200 });
    expect(input.drain().steer).toBeCloseTo(0.1);
  });

  it('[REQ-SLED-16] 無効の間の入力は捨てるが、スワイプの通知はする', () => {
    const { target, input } = setup();
    input.setEnabled(false);
    const onSwipe = vi.fn();
    input.onSwipe(onSwipe);
    pointer(target, 'pointerdown', { x: 100, t: 0 });
    pointer(target, 'pointermove', { x: 200, t: 30 });
    pointer(target, 'pointerup', { x: 260, t: 60 });
    expect(input.drain()).toEqual({ steer: 0, flick: 0, sharp: 0 });
    expect(onSwipe).toHaveBeenCalledWith(1);
  });

  it('短すぎる移動はスワイプとして通知しない', () => {
    const { target, input } = setup();
    const onSwipe = vi.fn();
    input.onSwipe(onSwipe);
    pointer(target, 'pointerdown', { x: 100, t: 0 });
    pointer(target, 'pointerup', { x: 105, t: 300 });
    expect(onSwipe).not.toHaveBeenCalled();
  });
});
