import type { VfxTuning } from '../../config/tuning.ts';
import type { GameEvent } from '../../sim/game/events.ts';
import type { Entity } from '../../sim/stage/entity.ts';

/**
 * 画面効果（REQ-FEEL-11, 12）の時間の状態。three・DOM に依存しない。
 * 時間は描画フレームの実時間で減らす（スローで長引かない）。
 */
export interface ScreenFxState {
  mosh: number;
  flash: number;
  crash: number;
  /** ひと伸びが終わるまで保つ弱めの効果の割合（0..1。REQ-FEEL-11） */
  sustain: number;
  /** 光の閃きを出す側。-1 左 / 1 右 */
  side: -1 | 1;
}

/** シェーダーに渡す強さ（0..1） */
export interface ScreenFxLevels {
  readonly mosh: number;
  readonly flash: number;
  readonly riso: number;
  readonly sort: number;
  readonly active: boolean;
}

export function createScreenFxState(): ScreenFxState {
  return { mosh: 0, flash: 0, crash: 0, sustain: 0, side: 1 };
}

export function resetScreenFx(s: ScreenFxState): void {
  s.mosh = 0;
  s.flash = 0;
  s.crash = 0;
  s.sustain = 0;
}

/** かすめた側：障害物がソリの右（同じ x を含む）なら 1、左なら -1 */
export function nearMissSide(entityX: number, sledX: number): -1 | 1 {
  return entityX >= sledX ? 1 : -1;
}

export function triggerNearMiss(s: ScreenFxState, side: -1 | 1, t: VfxTuning): void {
  s.mosh = t.nearMissDuration;
  s.flash = t.flashDuration;
  s.side = side;
}

export function triggerCrash(s: ScreenFxState, t: VfxTuning): void {
  s.crash = t.crashDuration;
}

/** sim のイベントから効果を始める。対象でないイベントは無視する */
export function handleScreenFxEvent(
  s: ScreenFxState,
  ev: GameEvent,
  entities: readonly Entity[],
  sledX: number,
  t: VfxTuning,
): void {
  if (ev.type === 'nearMiss') {
    const e = entities[ev.entityId];
    const side = ev.side ?? nearMissSide(e ? e.x : sledX, sledX);
    triggerNearMiss(s, side, t);
  } else if (ev.type === 'crash') {
    triggerCrash(s, t);
  }
}

/**
 * 効果の時間を進める。sustainTarget は、ひと伸びが終わるまで弱めの効果を保つ割合の目標（0..1。REQ-FEEL-11）。
 * 描画が sim から作る：ひと伸びを待っている間と保っている間は 1、戻っている間は上乗せの残りの割合、それ以外は 0
 */
export function stepScreenFx(
  s: ScreenFxState,
  dt: number,
  t: Pick<VfxTuning, 'surgeFxFade'>,
  sustainTarget = 0,
): void {
  s.mosh = Math.max(s.mosh - dt, 0);
  s.flash = Math.max(s.flash - dt, 0);
  s.crash = Math.max(s.crash - dt, 0);
  const k = t.surgeFxFade > 0 ? 1 - Math.exp(-Math.max(dt, 0) / t.surgeFxFade) : 1;
  const target = Math.min(Math.max(sustainTarget, 0), 1);
  s.sustain += (target - s.sustain) * k;
  if (s.sustain < 1e-3 && target === 0) s.sustain = 0;
}

/** ひと伸びの状態から、弱めの効果を保つ割合の目標を作る（REQ-FEEL-11） */
export function surgeSustain(
  sim: { readonly surgeTimer: number; readonly surgeHold: number; readonly surgeSpeed: number },
  surgeSpeed: number,
): number {
  if (sim.surgeTimer > 0 || sim.surgeHold > 0) return 1;
  return surgeSpeed > 0 ? Math.min(Math.max(sim.surgeSpeed / surgeSpeed, 0), 1) : 0;
}

const ratio = (left: number, duration: number): number =>
  duration > 0 ? Math.min(Math.max(left / duration, 0), 1) : 0;

/** 006 design「効果の強さ」の表 */
export function screenFxLevels(s: ScreenFxState, t: VfxTuning): ScreenFxLevels {
  const pm = ratio(s.mosh, t.nearMissDuration);
  const pf = ratio(s.flash, t.flashDuration);
  const pc = ratio(s.crash, t.crashDuration);
  // 強い効果が薄れたあとも、ひと伸びが終わるまでは弱めの効果を残す
  const weak = t.surgeFxLevel * s.sustain;
  const mosh = Math.max(pm > 0 ? pm ** 0.8 : 0, weak);
  const flash = Math.max(pf > 0 ? pf ** 1.5 : 0, weak);
  const riso = t.crashStrength * pc;
  const sort = t.crashStrength * pc * pc;
  return { mosh, flash, riso, sort, active: mosh > 0 || flash > 0 || riso > 0 || sort > 0 };
}

const smoothstep = (a: number, b: number, x: number): number => {
  const u = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return u * u * (3 - 2 * u);
};

/**
 * 画面の位置（uv、0..1）での効果の倍率。端ほど 1、中央ほど centerStrength（006 design「端ほど強くする」）。
 * シェーダー（screenFxShader.ts の edgeMask）と同じ式
 */
export function edgeMask(u: number, v: number, t: VfxTuning): number {
  const d = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
  return t.centerStrength + (1 - t.centerStrength) * smoothstep(t.edgeInner, t.edgeOuter, d);
}
