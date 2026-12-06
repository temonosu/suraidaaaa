/** 指を離した位置が、ボタンの外へこの距離（CSS px）までなら押したことにする（REQ-FLOW-10） */
export const PRESS_SLOP = 16;

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface PointerLike {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
}

/**
 * ボタンを押したかの判定（DOM に依存しない部分。REQ-FLOW-10）。
 * 押した指と同じ指を、ボタンの近く（PRESS_SLOP まで）で離したら、その場で押したことにする。
 * click を待たないので遅延がなく、指が少し動いても押せる
 */
export class PressTracker {
  private active: number | null = null;
  private readonly rect: () => Rect;

  constructor(rect: () => Rect) {
    this.rect = rect;
  }

  down(e: PointerLike): void {
    if (this.active === null) this.active = e.pointerId;
  }

  /** 押したことになったら true */
  up(e: PointerLike): boolean {
    if (e.pointerId !== this.active) return false;
    this.active = null;
    const r = this.rect();
    return (
      e.clientX >= r.left - PRESS_SLOP &&
      e.clientX <= r.right + PRESS_SLOP &&
      e.clientY >= r.top - PRESS_SLOP &&
      e.clientY <= r.bottom + PRESS_SLOP
    );
  }

  cancel(e: PointerLike): void {
    if (e.pointerId === this.active) this.active = null;
  }
}

/**
 * すぐ反応するボタン（REQ-FLOW-10）。#ui の中に置く。
 * 押した操作は #app（スワイプの入力）に届けない。#app が指をキャプチャすると、ボタンで click が起きないため
 */
export function tapButton(className: string, html: string, onPress: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `tap-button ${className}`;
  b.innerHTML = html;
  const tracker = new PressTracker(() => b.getBoundingClientRect());
  const stop = (e: Event): void => e.stopPropagation();
  b.addEventListener('pointerdown', (e) => {
    stop(e);
    tracker.down(e);
    // 指を離すまでこのボタンで受ける（ボタンの外へ少し動いても pointerup が届く）
    try {
      b.setPointerCapture(e.pointerId);
    } catch {
      // キャプチャできなくても、ボタンの上で離せば押せる
    }
  });
  b.addEventListener('pointerup', (e) => {
    stop(e);
    if (tracker.up(e)) onPress();
  });
  b.addEventListener('pointercancel', (e) => {
    stop(e);
    tracker.cancel(e);
  });
  for (const type of ['mousedown', 'mouseup', 'touchstart', 'touchend']) {
    b.addEventListener(type, stop);
  }
  // キーボード（Enter・スペース）での click だけを受ける。指やマウスは pointerup で処理済み
  b.addEventListener('click', (e) => {
    stop(e);
    if (e.detail === 0) onPress();
  });
  return b;
}
