import type { AudioTuning } from '../config/tuning.ts';
import type { AudioOut } from './AudioOut.ts';
import { bgmLevel, type BgmStep } from './bgmPlan.ts';

/**
 * ステージの BGM（008 design）。HTMLAudioElement でストリーミング再生し、
 * Web Audio の Gain で音量とフェードを変える（iOS は audio.volume を無視するため）。
 * オン・オフとページの非表示の AudioContext の扱いは AudioOut が行う。
 * 音を出せない環境や再生の失敗では、エラーを出さずに何もしない（REQ-AUDIO-01）。
 */
export class Bgm {
  private readonly audio: HTMLAudioElement;
  private readonly tuning: AudioTuning;
  private readonly out: AudioOut;
  private level: GainNode | null = null;
  private muted: boolean;
  private hidden = false;
  private unlocked = false;
  /** 最後の流し方 */
  private step: BgmStep = { play: false, restart: false, level: 'off', fade: 0 };
  private stopTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(url: string, tuning: AudioTuning, out: AudioOut) {
    this.tuning = tuning;
    this.out = out;
    const muted = out.isMuted;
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

  /** 最初のユーザー操作で、AudioOut.unlock のあとに呼ぶ（REQ-AUDIO-01）。何度呼んでもよい */
  unlock(): void {
    const { ctx, bgmBus } = this.out;
    if (ctx && bgmBus && !this.level) {
      try {
        const source = ctx.createMediaElementSource(this.audio);
        const level = ctx.createGain();
        level.gain.value = 0;
        source.connect(level).connect(bgmBus);
        this.level = level;
        // Gain が音量を決め、オン・オフは AudioOut が行うので、要素の音量は 1 にする
        this.audio.volume = 1;
        this.audio.muted = false;
      } catch {
        this.level = null;
      }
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

  /** 音のオン・オフ（REQ-AUDIO-05）。Web Audio につないだあとは AudioOut が消すので、要素は消さない */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.level) this.audio.muted = muted;
  }

  /** ページの表示・非表示（REQ-AUDIO-03） */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) {
      this.audio.pause();
      return;
    }
    if (this.step.play) this.playSafe();
  }

  private setLevel(value: number, fade: number): void {
    if (this.level) {
      this.out.ramp(this.level.gain, value, fade);
    } else {
      // AudioContext がない環境ではフェードせずに変える
      this.audio.volume = Math.min(Math.max(value, 0), 1);
    }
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
