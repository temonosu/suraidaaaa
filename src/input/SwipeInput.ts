import type { FlickTuning } from '../config/tuning.ts';
import type { InputFrame } from '../sim/types.ts';
import { detectFlick, detectSharp, type MoveSample } from './flick.ts';

/** SwipeInput が必要とする最小限の要素（テストで偽装しやすくするため） */
export interface PointerTarget {
  readonly clientWidth: number;
  addEventListener(type: string, listener: (e: Event) => void): void;
  removeEventListener(type: string, listener: (e: Event) => void): void;
  setPointerCapture?(pointerId: number): void;
}

/** 使うのは PointerEvent のこの部分だけ */
interface PointerLike {
  readonly pointerId: number;
  readonly clientX: number;
  readonly timeStamp: number;
}

/**
 * Pointer Events を、画面幅で正規化したステア量とフリックに変換する（002 design）。
 * - 最初の指だけを追跡する（REQ-SLED-14）。マウスも同じに扱う（REQ-SLED-15）
 * - 縦方向の移動は使わない（REQ-SLED-09）
 * - 無効の間は入力を捨てる（REQ-SLED-16）が、画面遷移用のスワイプ通知は行う
 */
export class SwipeInput {
  private readonly target: PointerTarget;
  private readonly tuning: FlickTuning;
  private enabled = false;
  private activeId: number | null = null;
  private lastX = 0;
  private startX = 0;
  private samples: MoveSample[] = [];
  private steer = 0;
  private flick: -1 | 0 | 1 = 0;
  private sharp: -1 | 0 | 1 = 0;
  private readonly swipeListeners: Array<(dir: -1 | 1) => void> = [];
  private readonly handlers: Array<[string, (e: Event) => void]>;

  constructor(target: PointerTarget, tuning: FlickTuning) {
    this.target = target;
    this.tuning = tuning;
    this.handlers = [
      ['pointerdown', (e) => this.onDown(e as unknown as PointerLike)],
      ['pointermove', (e) => this.onMove(e as unknown as PointerLike)],
      ['pointerup', (e) => this.onUp(e as unknown as PointerLike)],
      ['pointercancel', (e) => this.onCancel(e as unknown as PointerLike)],
      ['lostpointercapture', (e) => this.onCancel(e as unknown as PointerLike)],
    ];
    for (const [type, h] of this.handlers) target.addEventListener(type, h);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.steer = 0;
    this.flick = 0;
    this.sharp = 0;
  }

  /** ページが非表示になったときなど、追跡を打ち切る（REQ-SLED-17） */
  cancel(): void {
    this.activeId = null;
    this.samples = [];
  }

  /** 溜まった入力を取り出してリセットする（NFR-SLED-01） */
  drain(): InputFrame {
    const frame: InputFrame = { steer: this.steer, flick: this.flick, sharp: this.sharp };
    this.steer = 0;
    this.flick = 0;
    this.sharp = 0;
    return frame;
  }

  onSwipe(listener: (dir: -1 | 1) => void): void {
    this.swipeListeners.push(listener);
  }

  dispose(): void {
    for (const [type, h] of this.handlers) this.target.removeEventListener(type, h);
    this.swipeListeners.length = 0;
  }

  private width(): number {
    return Math.max(this.target.clientWidth, 1);
  }

  private onDown(e: PointerLike): void {
    if (this.activeId !== null) return;
    this.activeId = e.pointerId;
    this.lastX = e.clientX;
    this.startX = e.clientX;
    this.samples = [{ t: e.timeStamp, x: e.clientX / this.width() }];
    try {
      this.target.setPointerCapture?.(e.pointerId);
    } catch {
      // キャプチャできなくても動作は続ける
    }
  }

  private onMove(e: PointerLike): void {
    if (e.pointerId !== this.activeId) return;
    const w = this.width();
    if (this.enabled) this.steer += (e.clientX - this.lastX) / w;
    this.lastX = e.clientX;
    this.samples.push({ t: e.timeStamp, x: e.clientX / w });
    const keepFrom = e.timeStamp - this.tuning.flickWindowMs * 2;
    while (this.samples.length > 2 && (this.samples[0]?.t ?? 0) < keepFrom) this.samples.shift();
    // 指を速く動かしている間は急旋回（REQ-SLED-20）。最後の向きを次のステップへ渡す
    if (this.enabled) {
      const sharp = detectSharp(this.samples, e.timeStamp, this.tuning);
      if (sharp !== 0) this.sharp = sharp;
    }
  }

  private onUp(e: PointerLike): void {
    if (e.pointerId !== this.activeId) return;
    this.onMove(e);
    const w = this.width();
    if (this.enabled) {
      const flick = detectFlick(this.samples, e.timeStamp, this.tuning);
      if (flick !== 0) this.flick = flick;
    }
    const total = (e.clientX - this.startX) / w;
    if (Math.abs(total) >= this.tuning.swipeMinDistance) {
      const dir = total > 0 ? 1 : -1;
      for (const l of this.swipeListeners) l(dir);
    }
    this.cancel();
  }

  private onCancel(e: PointerLike): void {
    if (e.pointerId !== this.activeId) return;
    this.cancel();
  }
}
