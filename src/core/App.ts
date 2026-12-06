import type { Sound } from '../audio/Sound.ts';
import type { Tuning } from '../config/tuning.ts';
import { SwipeInput } from '../input/SwipeInput.ts';
import { eventFeedback } from '../render/fx/eventFeedback.ts';
import { GameView } from '../render/game/GameView.ts';
import type { ModelFactory } from '../render/models/ModelFactory.ts';
import type { GameEvent } from '../sim/game/events.ts';
import { GameSim } from '../sim/game/GameSim.ts';
import { finalScore } from '../sim/scoring/finalScore.ts';
import { applyDifficulty, DIFFICULTIES, type Difficulty } from '../sim/stage/difficulty.ts';
import type { StageDef } from '../sim/stage/stageDef.ts';
import type { SnowUniforms } from '../render/snow/snowCover.ts';
import { NO_INPUT } from '../sim/types.ts';
import { EdgeGlow } from '../ui/EdgeGlow.ts';
import { countdownLabel } from '../ui/format.ts';
import { GameScreens } from '../ui/GameScreens.ts';
import { vibrate } from '../ui/haptics.ts';
import { Hud } from '../ui/Hud.ts';
import { Popups } from '../ui/Popups.ts';
import { SoundToggle } from '../ui/SoundToggle.ts';
import { bestKey, type BestRecord, type BestStore, type SettingsStore } from '../ui/storage.ts';
import { WipeFrame } from '../ui/WipeFrame.ts';
import { INITIAL_FLOW, nextFlow, type FlowEvent, type FlowState, type Phase } from './flow.ts';

export const GAME_NAME = 'ジェットソリ（仮）';

export interface AppDeps {
  readonly root: HTMLElement;
  readonly ui: HTMLElement;
  readonly factory: ModelFactory;
  readonly tuning: Tuning;
  /** タイトルで選べるステージ（REQ-FLOW-01）。1 つ以上 */
  readonly stages: readonly StageDef[];
  readonly best: BestStore;
  /** 雪の表現の uniform（012）。省略時は GameView が作る */
  readonly snow?: SnowUniforms;
  /** BGM と効果音（008）。省略時は音を出さない */
  readonly sound?: Sound;
  readonly settings?: SettingsStore;
}

/**
 * 画面の流れ（core/flow.ts）に沿って、sim・描画・UI・入力をつなぐ（007 design）。
 * フェーズが変わったときにだけ副作用（sim の作り直し、画面の切り替え、入力の有効化、保存）を行う。
 */
export class App {
  readonly view: GameView;
  private readonly deps: AppDeps;
  private readonly input: SwipeInput;
  private readonly hud: Hud;
  private readonly screens: GameScreens;
  private readonly popups: Popups;
  private readonly edgeGlow: EdgeGlow;
  private readonly wipe: WipeFrame;
  private flow: FlowState = INITIAL_FLOW;
  private sim: GameSim;
  /** タイトルで選んだステージ（deps.stages の番号）と難易度。null はまだ選んでいない */
  private stageIndex: number | null = null;
  private difficulty: Difficulty = 'normal';
  /** 難易度を当てたステージ定義（同じ組では同じものを使う。REQ-FLOW-12） */
  private readonly playable = new Map<string, StageDef>();
  private lastRender: number | null = null;

  constructor(deps: AppDeps) {
    this.deps = deps;
    const { root, ui, factory, tuning } = deps;
    this.view = new GameView(factory, tuning, deps.snow);
    this.hud = new Hud(ui, tuning.score);
    this.edgeGlow = new EdgeGlow(ui);
    this.wipe = new WipeFrame(ui);
    this.popups = new Popups(ui);
    this.screens = new GameScreens(ui, GAME_NAME, {
      selectStage: (i) => this.selectStage(i),
      start: (i, d) => {
        if (this.flow.phase !== 'title') return;
        this.selectStage(i);
        this.difficulty = d;
        this.dispatch({ type: 'press', action: 'start' });
      },
      press: (action) => this.dispatch({ type: 'press', action }),
    });
    if (deps.stages.length === 0) throw new Error('ステージがありません');
    this.input = new SwipeInput(root, tuning.input);
    this.input.onSwipe((dir) => this.dispatch({ type: 'swipe', dir }));
    document.addEventListener('visibilitychange', () => {
      const hidden = document.visibilityState === 'hidden';
      deps.sound?.setHidden(hidden);
      if (hidden) this.dispatch({ type: 'hidden' });
    });
    // 音（008）：最初のユーザー操作で音を出せる状態にし（REQ-AUDIO-01）、オン・オフのボタンを置く（REQ-AUDIO-05）
    const { sound, settings } = deps;
    if (sound) {
      const unlock = (): void => sound.unlock();
      for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
        document.addEventListener(type, unlock, { capture: true });
      }
      new SoundToggle(ui, settings?.loadMuted() ?? false, (muted) => {
        settings?.saveMuted(muted);
        sound.setMuted(muted);
        sound.unlock();
      });
    }
    this.sim = this.newSim();
    this.enter('title', 'title');
  }

  /** 画面の大きさが変わったとき */
  resize(aspect: number): void {
    this.view.setAspect(aspect);
    this.layoutWipe();
  }

  /** ワイプの枠の内側を測り、描画に渡す（REQ-FLOW-11） */
  private layoutWipe(): void {
    this.view.setWipe(this.wipe.visible ? this.wipe.rect(this.deps.root) : null);
  }

  get phase(): Phase {
    return this.flow.phase;
  }

  /** 選んでいるステージ（難易度を当てる前） */
  private get baseStage(): StageDef {
    const { stages } = this.deps;
    return stages[this.stageIndex ?? 0] ?? (stages[0] as StageDef);
  }

  /** 選んでいるステージに難易度を当てたもの（REQ-FLOW-12） */
  private get stage(): StageDef {
    const base = this.baseStage;
    const key = `${this.stageIndex ?? 0}:${this.difficulty}`;
    let st = this.playable.get(key);
    if (!st) {
      st = applyDifficulty(base, this.difficulty, this.deps.tuning.difficulty);
      this.playable.set(key, st);
    }
    return st;
  }

  /** タイトルでステージを選んだら、タイトルの背景もそのステージにする */
  private selectStage(i: number): void {
    const changed = this.stageIndex !== null && this.stageIndex !== i;
    this.stageIndex = i;
    if (changed && this.flow.phase === 'title') this.sim = this.newSim();
  }

  private newSim(): GameSim {
    const sim = new GameSim(this.stage, this.deps.tuning);
    this.view.setSim(sim);
    return sim;
  }

  private dispatch(e: FlowEvent): void {
    const prev = this.flow.phase;
    this.flow = nextFlow(this.flow, e, this.deps.tuning.flow);
    if (this.flow.phase !== prev) this.enter(this.flow.phase, prev);
  }

  /** フェーズに入ったときの副作用 */
  private enter(phase: Phase, prev: Phase): void {
    document.body.dataset['phase'] = phase;
    // BGM の流し方と画面の音（008 REQ-AUDIO-02, REQ-AUDIO-03, REQ-AUDIO-11）
    this.deps.sound?.enter(phase, prev);
    this.screens.show(phase);
    // タイトルでは四つん這いの乗り手 4 人を出し、ソリを隠す（REQ-FLOW-01）
    this.view.setTitleMode(phase === 'title');
    const playing = phase === 'playing';
    this.input.setEnabled(playing);
    if (!playing) this.input.cancel();
    const hud =
      phase === 'countdown' || phase === 'playing' || phase === 'goal' || phase === 'paused';
    this.hud.setVisible(hud);
    // ワイプは HUD と同じ画面で出す（REQ-FLOW-11）
    this.wipe.setVisible(hud);
    this.layoutWipe();

    switch (phase) {
      case 'title': {
        if (prev !== 'title') this.sim = this.newSim();
        this.popups.clear();
        this.edgeGlow.clear();
        const { best, stages } = this.deps;
        this.screens.setTitle(
          stages.map((st) => ({
            name: st.name,
            best: Object.fromEntries(
              DIFFICULTIES.map((d) => [d, best.load(bestKey(st.id, d))]),
            ) as Record<Difficulty, BestRecord | null>,
          })),
          this.stageIndex,
        );
        break;
      }
      case 'countdown': {
        // タイトルやリザルトから来たら、同じ配置で作り直す（REQ-FLOW-07）
        if (prev === 'result' || prev === 'title') {
          this.sim = this.newSim();
          this.popups.clear();
          this.edgeGlow.clear();
        }
        const label = countdownLabel(this.flow.timer, this.deps.tuning.flow.countdown);
        this.screens.setCountdown(label);
        this.deps.sound?.countdown(label);
        this.updateHud();
        break;
      }
      case 'result': {
        const { sim, stage, difficulty } = this;
        const { tuning, best } = this.deps;
        const final = finalScore(sim.score.points, sim.finishTime, stage, tuning.score);
        const newBest = best.submit(bestKey(stage.id, difficulty), {
          score: final.total,
          rank: final.rank,
          time: sim.finishTime,
        });
        this.screens.setResult({
          time: sim.finishTime,
          final,
          score: sim.score,
          newBest,
          place: sim.place(),
          totalRacers: sim.rivals.length + 1,
          stageName: stage.name,
          difficulty,
        });
        this.deps.sound?.result(final.rank);
        break;
      }
      default:
        break;
    }
  }

  /** 固定ステップごとに呼ぶ */
  update(dt: number): void {
    const { phase } = this.flow;
    const { tuning } = this.deps;
    if (phase === 'playing') {
      this.sim.step(this.input.drain(), dt);
      this.flushEvents();
      if (this.sim.finished) this.dispatch({ type: 'goal' });
    } else if (phase === 'goal') {
      // ゴール後は操作なしで走り続け、スローにする
      this.sim.step(NO_INPUT, dt * tuning.flow.goalTimeScale);
      this.flushEvents();
    }
    this.dispatch({ type: 'tick', dt });
    if (this.flow.phase === 'countdown') {
      const label = countdownLabel(this.flow.timer, tuning.flow.countdown);
      this.screens.setCountdown(label);
      this.deps.sound?.countdown(label);
    }
  }

  private flushEvents(): void {
    const { sim } = this;
    if (sim.events.length === 0) return;
    const events: GameEvent[] = sim.events.splice(0);
    this.view.handleEvents(sim, events, (ev) => eventFeedback(ev).trauma);
    this.deps.sound?.events(events, sim);
    for (const ev of events) {
      const fb = eventFeedback(ev);
      if (fb.text) this.popups.show(fb.text, fb.className);
      if (ev.type === 'scrape') this.edgeGlow.flash(ev.side);
      vibrate(fb.vibrateMs);
    }
  }

  private updateHud(): void {
    const { sim } = this;
    this.hud.update({
      time: sim.finished ? sim.finishTime : sim.time,
      speed: sim.sled.speed,
      points: sim.score.points,
      combo: sim.score.combo,
      gauge: sim.boostGauge,
      boosting: sim.boosting,
      progress: sim.sled.distance / sim.stage.length,
      place: sim.place(),
      totalRacers: sim.rivals.length + 1,
    });
  }

  /** 描画フレームごとに呼ぶ */
  render(alpha: number): void {
    const now = performance.now();
    const frameDt = this.lastRender === null ? 0 : Math.min((now - this.lastRender) / 1000, 0.1);
    this.lastRender = now;
    // 止まっているフェーズでは補間しない（最後のステップの状態を描く）
    const moving = this.flow.phase === 'playing' || this.flow.phase === 'goal';
    this.view.render(this.sim, moving ? alpha : 1, frameDt);
    this.deps.sound?.frame(this.sim, this.flow.phase, frameDt);
    this.updateHud();
  }

  /** 開発ビルドで見た目を確かめるため、画面効果だけを出す（006 REQ-FEEL-11〜13） */
  previewScreenFx(kind: 'nearMiss' | 'crash' | 'scrape', side: -1 | 1): void {
    this.view.previewScreenFx(kind, side);
    if (kind === 'scrape') this.edgeGlow.flash(side);
  }

  /** 調整値（フォグなど）の変更をシーンに反映する */
  applyTuning(): void {
    this.view.applyTuning();
  }
}
