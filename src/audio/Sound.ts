import type { Tuning } from '../config/tuning.ts';
import type { Phase } from '../core/flow.ts';
import type { GameEvent } from '../sim/game/events.ts';
import type { GameSim } from '../sim/game/GameSim.ts';
import type { Rank } from '../sim/scoring/finalScore.ts';
import { AudioOut } from './AudioOut.ts';
import { Bgm } from './Bgm.ts';
import { bgmPlan } from './bgmPlan.ts';
import { countdownCue, cueForEvent, goalCue, rankCue, type CueContext } from './sfx/cues.ts';
import { landPress, landStrength, type MixInput } from './sfx/mix.ts';
import { Sfx } from './sfx/Sfx.ts';

/**
 * 音の窓口（008 design「App とのつなぎ」）。BGM と効果音をまとめ、
 * 画面の切り替え・描画フレーム・sim のイベントを受ける。sim は読むだけ。
 */
export class Sound {
  private readonly tuning: Tuning;
  private readonly out: AudioOut;
  private readonly bgm: Bgm;
  private readonly sfx: Sfx;
  private readonly input: MixInput;
  /** 浮いている時間（s。描画の時間） */
  private airTime = 0;
  /** 最後の着地の強さと、そこからの時間（s） */
  private landS = 0;
  private landSince = Infinity;
  private lastCount = '';
  private readonly cueCtx: CueContext & { combo: number; sledX: number; landStrength: number };
  private sim: GameSim | null = null;

  constructor(opts: { bgmUrl: string; tuning: Tuning; muted: boolean }) {
    this.tuning = opts.tuning;
    this.out = new AudioOut(opts.tuning.audio, opts.muted);
    this.bgm = new Bgm(opts.bgmUrl, opts.tuning.audio, this.out);
    this.sfx = new Sfx(this.out, opts.tuning.audio);
    this.sfx.prepare();
    this.input = {
      phase: 'title',
      speed: 0,
      timeScale: 1,
      vx: 0,
      maxVx: opts.tuning.sled.maxLateralSpeed,
      airborne: false,
      boosting: false,
      sharp: false,
      distance: 0,
      landPress: 0,
    };
    this.cueCtx = {
      combo: 0,
      sledX: 0,
      landStrength: 0.25,
      entityX: (id) => this.sim?.entities.find((e) => e.id === id)?.x ?? null,
    };
  }

  /** 最初のユーザー操作で呼ぶ（REQ-AUDIO-01）。何度呼んでもよい */
  unlock(): void {
    this.out.unlock();
    this.bgm.unlock();
    this.sfx.ensure();
  }

  /** 音のオン・オフ（REQ-AUDIO-05、REQ-AUDIO-12） */
  setMuted(muted: boolean): void {
    this.out.setMuted(muted);
    this.bgm.setMuted(muted);
  }

  /** ページの表示・非表示（REQ-AUDIO-03） */
  setHidden(hidden: boolean): void {
    this.out.setHidden(hidden);
    this.bgm.setHidden(hidden);
  }

  /** 画面に入ったとき（REQ-AUDIO-02, 03, 11） */
  enter(phase: Phase, prev: Phase): void {
    this.bgm.apply(bgmPlan(phase, prev, this.tuning.audio));
    if (phase === 'countdown') this.lastCount = '';
    if (phase === 'goal') this.sfx.play(goalCue());
    if (phase === 'countdown' && (prev === 'title' || prev === 'result')) {
      this.airTime = 0;
      this.landS = 0;
      this.landSince = Infinity;
    }
  }

  /** リザルトのランクが決まったとき（REQ-AUDIO-11） */
  result(rank: Rank): void {
    this.sfx.play(rankCue(rank));
  }

  /** カウントダウンの表示。変わったときだけ鳴らす（REQ-AUDIO-11） */
  countdown(label: string): void {
    if (label === this.lastCount) return;
    this.lastCount = label;
    this.sfx.play(countdownCue(label));
  }

  /** 描画フレームごとに呼ぶ（REQ-AUDIO-06〜08）。dt は描画の経過時間（s） */
  frame(sim: GameSim, phase: Phase, dt: number): void {
    this.sim = sim;
    const running = phase === 'playing' || phase === 'goal';
    if (running && sim.airborne) this.airTime += dt;
    if (running) this.landSince += dt;
    const input = this.input;
    input.phase = phase;
    input.speed = sim.sled.speed;
    input.timeScale = sim.timeScale * (phase === 'goal' ? this.tuning.flow.goalTimeScale : 1);
    input.vx = sim.sled.vx;
    input.airborne = sim.airborne;
    input.boosting = sim.boosting;
    input.sharp = sim.sled.dashTime > 0;
    input.distance = sim.sled.distance;
    input.landPress = landPress(this.landS, this.landSince, this.tuning.audio);
    this.out.applyTuning();
    this.sfx.update(input);
  }

  /** sim のイベント（REQ-AUDIO-07, 09, 10） */
  events(events: readonly GameEvent[], sim: GameSim): void {
    this.sim = sim;
    const ctx = this.cueCtx;
    ctx.combo = sim.score.combo;
    ctx.sledX = sim.sled.x;
    for (const ev of events) {
      if (ev.type === 'land') {
        // 浮いていた時間から着地の強さを決め、沈み込みを始める
        const s = landStrength(this.airTime, this.tuning.audio);
        ctx.landStrength = s;
        this.landS = s;
        this.landSince = 0;
        this.airTime = 0;
      }
      this.sfx.play(cueForEvent(ev, ctx, this.tuning.audio));
    }
  }
}
