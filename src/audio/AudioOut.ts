import type { AudioTuning } from '../config/tuning.ts';

/** オン・オフの切り替えの時間（s） */
const MUTE_FADE = 0.05;

type AudioContextCtor = new () => AudioContext;

function audioContextCtor(): AudioContextCtor | null {
  const g = globalThis as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

/**
 * 音の出口（008 design「効果音」）。AudioContext と、BGM・効果音の行き先（バス）、
 * 効果音のコンプレッサー、オン・オフ（REQ-AUDIO-05）、ページの非表示（REQ-AUDIO-03）をまとめる。
 *
 * BGM:   bgmBus ────────────────────────────────┐
 * 効果音: sfxBus → Compressor → sfxVolume(Gain) ─┤→ mute(Gain) → destination
 *
 * AudioContext を作れない環境では ctx が null のままで、効果音は鳴らさない（REQ-AUDIO-01）。
 */
export class AudioOut {
  ctx: AudioContext | null = null;
  bgmBus: GainNode | null = null;
  sfxBus: GainNode | null = null;
  private sfxVolume: GainNode | null = null;
  private mute: GainNode | null = null;
  private readonly tuning: AudioTuning;
  private muted: boolean;
  private hidden = false;
  private failed = false;

  constructor(tuning: AudioTuning, muted: boolean) {
    this.tuning = tuning;
    this.muted = muted;
  }

  /** 最初のユーザー操作で呼ぶ（REQ-AUDIO-01）。何度呼んでもよい。音を出せる状態なら true */
  unlock(): boolean {
    if (!this.ctx && !this.failed) {
      const Ctor = audioContextCtor();
      if (!Ctor) {
        this.failed = true;
        return false;
      }
      try {
        const ctx = new Ctor();
        const mute = ctx.createGain();
        mute.gain.value = this.muted ? 0 : 1;
        mute.connect(ctx.destination);
        const bgmBus = ctx.createGain();
        bgmBus.connect(mute);
        const sfxBus = ctx.createGain();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 6;
        comp.ratio.value = 4;
        comp.attack.value = 0.003;
        comp.release.value = 0.15;
        const sfxVolume = ctx.createGain();
        sfxVolume.gain.value = this.tuning.sfxVolume;
        sfxBus.connect(comp).connect(sfxVolume).connect(mute);
        this.ctx = ctx;
        this.mute = mute;
        this.bgmBus = bgmBus;
        this.sfxBus = sfxBus;
        this.sfxVolume = sfxVolume;
      } catch {
        this.failed = true;
        this.ctx = null;
        return false;
      }
    }
    const ctx = this.ctx;
    if (!ctx) return false;
    if (ctx.state !== 'running' && !this.hidden) ctx.resume().catch(() => undefined);
    return true;
  }

  /** 音のオン・オフ（REQ-AUDIO-05、REQ-AUDIO-12） */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.mute) this.ramp(this.mute.gain, muted ? 0 : 1, MUTE_FADE);
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** ページの表示・非表示（REQ-AUDIO-03）。BGM も効果音もまとめて止める */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    const ctx = this.ctx;
    if (!ctx) return;
    if (hidden) ctx.suspend().catch(() => undefined);
    else ctx.resume().catch(() => undefined);
  }

  /** 効果音全体の音量（調整値の変更をすぐ反映する） */
  applyTuning(): void {
    if (this.sfxVolume) this.sfxVolume.gain.value = this.tuning.sfxVolume;
  }

  /** 値を fade 秒でなめらかに変える（fade が 0 ならすぐ） */
  ramp(param: AudioParam, value: number, fade: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    if (fade <= 0) param.setValueAtTime(value, now);
    else param.setTargetAtTime(value, now, fade / 3);
  }
}
