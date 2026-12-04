import { advance } from './fixedStepper.ts';

export interface LoopHandlers {
  /** 固定ステップの長さ（秒） */
  readonly step: number;
  /** 1フレームで進める時間の上限（秒） */
  readonly maxFrameDt?: number;
  /** 固定ステップごとに呼ばれる */
  update(dt: number): void;
  /** 毎フレーム呼ばれる。alpha は直前のステップと次のステップの間の補間係数 */
  render(alpha: number): void;
}

export interface LoopControl {
  stop(): void;
}

/**
 * requestAnimationFrame で回るゲームループ。
 * ページが非表示の間は止め、再開時は経過時間を数え直す（処理が一気に進まないように）。
 */
export function startLoop(h: LoopHandlers): LoopControl {
  const maxFrameDt = h.maxFrameDt ?? 0.25;
  let accumulator = 0;
  let last: number | null = null;
  let rafId: number | null = null;
  let stopped = false;

  const frame = (now: number): void => {
    rafId = null;
    if (stopped) return;
    const frameDt = last === null ? 0 : (now - last) / 1000;
    last = now;
    const r = advance(accumulator, frameDt, h.step, maxFrameDt);
    accumulator = r.accumulator;
    for (let i = 0; i < r.steps; i++) h.update(h.step);
    h.render(r.alpha);
    schedule();
  };

  const schedule = (): void => {
    if (stopped || rafId !== null || document.visibilityState === 'hidden') return;
    rafId = requestAnimationFrame(frame);
  };

  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
    } else {
      last = null;
      schedule();
    }
  };

  document.addEventListener('visibilitychange', onVisibility);
  schedule();

  return {
    stop() {
      stopped = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
