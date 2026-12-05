import type { AudioTuning } from '../../config/tuning.ts';
import type { Phase } from '../../core/flow.ts';

/**
 * 鳴り続ける音（雪、ジェット、風）の音量・高さ・明るさを、ソリの状態から決める（008 design。純粋）。
 * 戻り値のオブジェクトは呼ぶ側が持ち、毎フレーム書き換える（オブジェクトを作らない。NFR-AUDIO-02）
 */

/** mix に渡すソリの状態 */
export interface MixInput {
  phase: Phase;
  /** 前進速度（m/s） */
  speed: number;
  /** ゲーム内の時間の速さ（スロー、ゴール後のスローを含む。1 で通常） */
  timeScale: number;
  /** 横の速さ（m/s） */
  vx: number;
  /** 横の速さの上限の目安（m/s。sled.maxLateralSpeed） */
  maxVx: number;
  airborne: boolean;
  boosting: boolean;
  /** 急旋回中（002 REQ-SLED-20） */
  sharp: boolean;
  /** 進んだ距離（m） */
  distance: number;
  /** 着地の沈み込み（0..1。landPress） */
  landPress: number;
}

/** 雪を押し固めて進む音（REQ-AUDIO-06） */
export interface SnowMix {
  /** 擦れる音の音量とローパス（Hz） */
  hush: number;
  hushCutoff: number;
  /** 押し固める音（粗・細）の音量と、再生速度、バンドパスの中心（Hz） */
  coarse: number;
  fine: number;
  crunchRate: number;
  crunchCenter: number;
  /** 重さの音の音量とローパス（Hz） */
  rumble: number;
  rumbleCutoff: number;
  /** 雪しぶきの音量、中心（Hz）、左右（−1..1） */
  spray: number;
  sprayCenter: number;
  sprayPan: number;
}

/** ジェット音と風（REQ-AUDIO-08） */
export interface JetMix {
  roar: number;
  roarCutoff: number;
  whine: number;
  whineFreq: number;
  burner: number;
  wind: number;
  windCenter: number;
}

export function createSnowMix(): SnowMix {
  return {
    hush: 0,
    hushCutoff: 700,
    coarse: 0,
    fine: 0,
    crunchRate: 1,
    crunchCenter: 1600,
    rumble: 0,
    rumbleCutoff: 140,
    spray: 0,
    sprayCenter: 3500,
    sprayPan: 0,
  };
}

export function createJetMix(): JetMix {
  return {
    roar: 0,
    roarCutoff: 450,
    whine: 0,
    whineFreq: 520,
    burner: 0,
    wind: 0,
    windCenter: 500,
  };
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 雪の上を進んでいる画面か（プレイ中、ゴールの後） */
export function isRunning(phase: Phase): boolean {
  return phase === 'playing' || phase === 'goal';
}

/** 実際の速さ（速度 × ゲーム内の時間の速さ）の割合 v（0..1） */
export function speedRatio(input: MixInput, t: AudioTuning): number {
  const ve = input.speed * input.timeScale;
  const span = Math.max(t.sfxSpeedHigh - t.sfxSpeedLow, 1e-3);
  return clamp01((ve - t.sfxSpeedLow) / span);
}

/** 動き出し p（0..1）。止まっているときに雪の音を消す */
export function movingRatio(input: MixInput): number {
  return clamp01((input.speed * input.timeScale) / 8);
}

/**
 * 路面の固さのむら（0..1）。距離 d の 1 次元の値ノイズで、同じ場所では同じ値になる
 */
export function grainNoise(d: number): number {
  const i = Math.floor(d);
  const f = d - i;
  const u = f * f * (3 - 2 * f);
  const a = hash1(i);
  const b = hash1(i + 1);
  return a + (b - a) * u;
}

function hash1(i: number): number {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** 雪を押し固めて進む音（design の表）。浮いている間と、雪の上を進んでいない画面では 0 */
export function snowMix(input: MixInput, t: AudioTuning, out: SnowMix): SnowMix {
  const v = speedRatio(input, t);
  const p = movingRatio(input);
  const on = isRunning(input.phase) && !input.airborne ? 1 : 0;
  const g = on * p * t.snowVolume;
  const L = input.landPress;
  const u1 = 0.75 + 0.45 * grainNoise(input.distance / 1.7);
  const u2 = 0.7 + 0.6 * grainNoise(input.distance / 6.3 + 17);
  const l = clamp01(Math.abs(input.vx) / Math.max(input.maxVx, 1e-3));

  out.hush = 0.5 * g * (0.35 + 0.65 * v ** 0.8);
  out.hushCutoff = 700 + 3800 * v ** 1.2;
  // 急旋回中は雪を強く削る
  const sharpCrunch = input.sharp ? 1.3 : 1;
  out.coarse = 0.8 * g * (1 - v) ** 0.7 * u1 * (1 + 1.2 * L) * sharpCrunch;
  out.fine = 0.75 * g * v ** 0.6 * u1 * (1 + 1.2 * L) * sharpCrunch;
  out.crunchRate = 0.75 + 0.6 * v;
  out.crunchCenter = 1600 + 1600 * v;
  out.rumble = 0.3 * g * (0.6 + 0.8 * v) * u2 * (1 + 2 * L);
  out.rumbleCutoff = 140 + 120 * v;
  out.spray = 0.6 * g * l ** 1.3 * (0.4 + 0.6 * v) * (input.sharp ? 1.6 : 1);
  out.sprayCenter = 3500 + 1500 * l;
  out.sprayPan = 0.6 * Math.sign(input.vx);
  return out;
}

/** ジェット音と風（design の表）。カウントダウンはアイドリング、止まった画面では 0 */
export function jetMix(input: MixInput, t: AudioTuning, out: JetMix): JetMix {
  if (input.phase === 'countdown') {
    out.roar = 0.25 * t.jetVolume;
    out.roarCutoff = 450;
    out.whine = 0.12 * t.jetVolume;
    out.whineFreq = 520;
    out.burner = 0;
    out.wind = 0;
    out.windCenter = 500;
    return out;
  }
  if (!isRunning(input.phase)) {
    out.roar = 0;
    out.whine = 0;
    out.burner = 0;
    out.wind = 0;
    return out;
  }
  const v = speedRatio(input, t);
  const b = input.boosting ? 1 : 0;
  out.roar = (0.35 + 0.45 * v + 0.25 * b) * t.jetVolume;
  out.roarCutoff = 500 + 900 * v + 900 * b;
  out.whine = (0.1 + 0.06 * v) * t.jetVolume;
  out.whineFreq = (700 + 900 * v) * (1 + 0.15 * b) * (0.85 + 0.15 * clamp01(input.timeScale));
  out.burner = 0.5 * b * t.jetVolume;
  out.wind = t.windVolume * (0.15 + 0.85 * v ** 1.5) * (input.airborne ? 1.6 : 1);
  out.windCenter = 500 + 1500 * v;
  return out;
}

/** 着地の強さ（0.25..1）。浮いていた時間（s）が長いほど強い（REQ-AUDIO-07） */
export function landStrength(airTime: number, t: AudioTuning): number {
  const s = airTime / Math.max(t.landAirMax, 1e-3);
  return s < 0.25 ? 0.25 : s > 1 ? 1 : s;
}

/** 着地の沈み込み（0..1）。着地の強さ s から、着地後の時間 since（s）で消えていく */
export function landPress(s: number, since: number, t: AudioTuning): number {
  if (since < 0 || s <= 0) return 0;
  return s * Math.exp(-since / Math.max(t.landDecay, 1e-3));
}
