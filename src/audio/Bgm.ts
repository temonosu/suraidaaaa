import type { AudioTuning } from '../config/tuning.ts';
import { bgmLevel, type BgmStep } from './bgmPlan.ts';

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
 * ステージの BGM（008 design）。HTMLAudioElement でストリーミング再生し、
 * Web Audio の Gain で音量・フェード・オン・オフを変える（iOS は audio.volume を無視するため）。
 * 音を出せない環境や再生の失敗では、エラーを出さずに何もしない（REQ-AUDIO-01）。
 */
export class Bgm {
  private readonly audio: HTMLAudioElement;
  private readonly tuning: AudioTuning;
  private ctx: AudioContext | null = null;
  private level: GainNode | null = null;
  private mute: GainNode | null = null;
  private muted: boolean;
  private hidden = false;
  private unlocked = false;
  /** 最後の流し方 */
  private step: BgmStep = { play: false, restart: false, level: 'off', fade: 0 };
  private stopTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(url: string, tuning: AudioTuning, muted: boolean) {
    this.tuning = tuning;
    this.muted = muted;
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audio.src = url;
    // AudioContext がない環境のための音量（ある環境では Gain が決める）
    audio.volume = 0;
    audio.muted = muted;
    this.audio = audio;
  }

  /** 最初のユーザー操作で呼ぶ（REQ-AUDIO-01）。何度呼んでもよい */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = audioContextCtor();
      if (Ctor) {
        try {
          const ctx = new Ctor();
          const source = ctx.createMediaElementSource(this.audio);
          this.level = ctx.createGain();
          this.mute = ctx.createGain();
          this.level.gain.value = 0;
          this.mute.gain.value = this.muted ? 0 : 1;
          source.connect(this.level).connect(this.mute).connect(ctx.destination);
          this.ctx = ctx;
          // Gain が音量を決めるので、要素の音量は 1 にする
          this.audio.volume = 1;
          this.audio.muted = false;
        } catch {
          this.ctx = null;
        }
      }
    }
    if (this.ctx && this.ctx.state !== 'running' && !this.hidden) {
      this.ctx.resume().catch(() => undefined);
    }
    if (!this.unlocked) {
      this.unlocked = true;
      // iOS では、ユーザー操作の中で一度 play しておくと、あとから play できる
      if (!this.step.play) {
        this.playSafe().then(
          () => {
            if (!this.step.play) this.audio.pause();
          },
          () => undefined,
        );
      }
    }
    if (this.step.play && this.audio.paused && !this.hidden) this.playSafe();
  }

  /** 画面に入ったときの流し方を反映する（REQ-AUDIO-02, REQ-AUDIO-03） */
  apply(step: BgmStep): void {
    this.step = step;
    if (this.stopTimer !== null) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    const target = bgmLevel(step.level, this.tuning);
    if (step.restart) {
      try {
        this.audio.currentTime = 0;
      } catch {
        // メタデータを読む前は動かせない。そのまま頭から流れる
      }
      this.setLevel(0, 0);
    }
    if (step.play) {
      if (!this.hidden) this.playSafe();
      this.setLevel(target, step.fade);
      return;
    }
    this.setLevel(0, step.fade);
    this.stopTimer = setTimeout(() => {
      this.stopTimer = null;
      if (!this.step.play) this.audio.pause();
    }, step.fade * 1000);
  }

  /** 音のオン・オフ（REQ-AUDIO-05） */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.mute) {
      this.ramp(this.mute.gain, muted ? 0 : 1, MUTE_FADE);
    } else {
      this.audio.muted = muted;
    }
  }

  /** ページの表示・非表示（REQ-AUDIO-03） */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) {
      this.audio.pause();
      this.ctx?.suspend().catch(() => undefined);
      return;
    }
    this.ctx?.resume().catch(() => undefined);
    if (this.step.play) this.playSafe();
  }

  private setLevel(value: number, fade: number): void {
    if (this.ctx && this.level) {
      this.ramp(this.level.gain, value, fade);
    } else {
      // AudioContext がない環境ではフェードせずに変える
      this.audio.volume = Math.min(Math.max(value, 0), 1);
    }
  }

  private ramp(param: AudioParam, value: number, fade: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    if (fade <= 0) param.setValueAtTime(value, now);
    else param.setTargetAtTime(value, now, fade / 3);
  }

  /** 再生する。自動再生の制限などで失敗しても、エラーにしない */
  private playSafe(): Promise<void> {
    try {
      return this.audio.play().catch(() => undefined);
    } catch {
      return Promise.resolve();
    }
  }
}
