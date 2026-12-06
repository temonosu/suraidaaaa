import type { Phase, PressAction } from '../core/flow.ts';
import type { Difficulty } from '../sim/stage/difficulty.ts';
import type { FinalScore } from '../sim/scoring/finalScore.ts';
import type { ScoreState } from '../sim/scoring/scoring.ts';
import { formatScore, formatTime } from './format.ts';
import type { BestRecord } from './storage.ts';
import { tapButton } from './tapButton.ts';

/** 難易度の表示名（REQ-FLOW-12） */
export const DIFFICULTY_LABEL: Readonly<Record<Difficulty, string>> = {
  normal: 'ふつう',
  hard: 'むずかしい',
};

/** タイトルに並べるステージ（REQ-FLOW-01） */
export interface TitleStage {
  readonly name: string;
  readonly best: Readonly<Record<Difficulty, BestRecord | null>>;
}

export interface ScreenHandlers {
  /** タイトルでステージを選んだとき（難易度を選ぶ前） */
  selectStage(index: number): void;
  /** タイトルで難易度を選んだとき */
  start(index: number, d: Difficulty): void;
  /** リザルトと一時停止のボタン */
  press(action: Exclude<PressAction, 'start'>): void;
}

export interface ResultView {
  readonly time: number;
  readonly final: FinalScore;
  readonly score: ScoreState;
  readonly newBest: boolean;
  /** 最終順位（1..totalRacers。013 REQ-RIVAL-08） */
  readonly place?: number;
  readonly totalRacers?: number;
  /** ステージ名と難易度（REQ-FLOW-12） */
  readonly stageName?: string;
  readonly difficulty?: Difficulty;
}

const bestText = (b: BestRecord | null): string =>
  b ? `BEST ${formatScore(b.score)}（${b.rank}）` : 'BEST ―';

function screen(parent: HTMLElement, name: string, html: string): HTMLElement {
  const e = document.createElement('section');
  e.className = `screen screen--${name}`;
  e.dataset['screen'] = name;
  e.innerHTML = html;
  e.hidden = true;
  parent.appendChild(e);
  return e;
}

function q(root: HTMLElement, selector: string): HTMLElement {
  const e = root.querySelector<HTMLElement>(selector);
  if (!e) throw new Error(`${selector} が見つかりません`);
  return e;
}

/**
 * タイトル、カウントダウン、ゴール、リザルト、一時停止の画面（REQ-FLOW-01, 02, 04, 06, 09）。
 * 画面の操作はボタンで行う（REQ-FLOW-10）。リザルトと一時停止はスワイプでも操作できる（App が受ける）
 */
export class GameScreens {
  private readonly screens: Record<Exclude<Phase, 'playing'>, HTMLElement>;
  private readonly countdown: HTMLElement;
  private readonly handlers: ScreenHandlers;
  private stages: readonly TitleStage[] = [];
  private selected = 0;

  constructor(parent: HTMLElement, gameName: string, handlers: ScreenHandlers) {
    this.handlers = handlers;
    const title = screen(
      parent,
      'title',
      `<h1 class="title__name"></h1>
       <div class="title__menu">
         <div class="title__step" data-step="stage">
           <p class="title__label">ステージをえらぶ</p>
           <div class="title__list title__stages"></div>
         </div>
         <div class="title__step" data-step="difficulty" hidden>
           <p class="title__label title__stage"></p>
           <div class="title__list title__difficulties"></div>
         </div>
       </div>`,
    );
    q(title, '.title__name').textContent = gameName;
    const diffStep = q(title, '[data-step="difficulty"]');
    const diffList = q(title, '.title__difficulties');
    for (const d of ['normal', 'hard'] as const) {
      const b = tapButton(
        `menu-button menu-button--${d}`,
        `<span class="menu-button__main">${DIFFICULTY_LABEL[d]}</span><span class="menu-button__sub"></span>`,
        () => this.handlers.start(this.selected, d),
      );
      b.dataset['difficulty'] = d;
      diffList.appendChild(b);
    }
    diffStep.appendChild(
      tapButton('menu-button menu-button--back', '← ステージをえらぶ', () =>
        this.showStep('stage'),
      ),
    );

    const result = screen(
      parent,
      'result',
      `<div class="result__rank"></div>
       <p class="result__stage"></p>
       <p class="result__new" hidden>NEW BEST!</p>
       <p class="result__total"></p>
       <p class="result__time"></p>
       <table class="result__table"><tbody></tbody></table>
       <div class="screen__buttons"></div>`,
    );
    q(result, '.screen__buttons').append(
      tapButton('menu-button menu-button--title', '← タイトルへ', () =>
        this.handlers.press('title'),
      ),
      tapButton('menu-button menu-button--retry', 'リトライ →', () => this.handlers.press('retry')),
    );
    const paused = screen(
      parent,
      'paused',
      `<p class="paused__title">一時停止中</p><div class="screen__buttons"></div>`,
    );
    q(paused, '.screen__buttons').append(
      tapButton('menu-button menu-button--resume', '再開', () => this.handlers.press('resume')),
    );

    this.screens = {
      title,
      countdown: screen(parent, 'countdown', `<div class="countdown__num"></div>`),
      goal: screen(parent, 'goal', `<div class="goal__text">GOAL!</div>`),
      result,
      paused,
    };
    this.countdown = q(this.screens.countdown, '.countdown__num');
  }

  show(phase: Phase): void {
    for (const [name, e] of Object.entries(this.screens)) e.hidden = name !== phase;
  }

  /**
   * タイトルのメニューを作り直す（REQ-FLOW-01）。
   * selected を渡すと、そのステージの難易度の選択から表示する（タイトルに戻ったとき）
   */
  setTitle(stages: readonly TitleStage[], selected: number | null): void {
    this.stages = stages;
    const t = this.screens.title;
    const list = q(t, '.title__stages');
    list.replaceChildren(
      ...stages.map((st, i) => {
        const b = tapButton(
          'menu-button menu-button--stage',
          `<span class="menu-button__main"></span><span class="menu-button__sub"></span>`,
          () => {
            this.selected = i;
            this.handlers.selectStage(i);
            this.showStep('difficulty');
          },
        );
        q(b, '.menu-button__main').textContent = st.name;
        q(b, '.menu-button__sub').textContent = bestText(st.best.normal);
        return b;
      }),
    );
    if (selected === null) {
      this.showStep('stage');
    } else {
      this.selected = selected;
      this.showStep('difficulty');
    }
  }

  private showStep(step: 'stage' | 'difficulty'): void {
    const t = this.screens.title;
    t.dataset['step'] = step;
    q(t, '[data-step="stage"]').hidden = step !== 'stage';
    q(t, '[data-step="difficulty"]').hidden = step !== 'difficulty';
    const st = this.stages[this.selected];
    if (step !== 'difficulty' || !st) return;
    q(t, '.title__stage').textContent = st.name;
    for (const b of t.querySelectorAll<HTMLElement>('[data-difficulty]')) {
      const d = b.dataset['difficulty'] as Difficulty;
      q(b, '.menu-button__sub').textContent = bestText(st.best[d]);
    }
  }

  setCountdown(label: string): void {
    if (this.countdown.textContent !== label) this.countdown.textContent = label;
  }

  setResult(r: ResultView): void {
    const s = this.screens.result;
    const rank = q(s, '.result__rank');
    rank.textContent = r.final.rank;
    rank.dataset['rank'] = r.final.rank;
    q(s, '.result__new').hidden = !r.newBest;
    q(s, '.result__stage').textContent =
      r.stageName !== undefined && r.difficulty !== undefined
        ? `${r.stageName}（${DIFFICULTY_LABEL[r.difficulty]}）`
        : '';
    q(s, '.result__total').textContent = `SCORE ${formatScore(r.final.total)}`;
    q(s, '.result__time').textContent = `TIME ${formatTime(r.time)}`;
    const rows: [string, string][] = [
      ...(r.place !== undefined && r.totalRacers !== undefined && r.totalRacers > 1
        ? ([['順位', `${r.place}位 / ${r.totalRacers}`]] as [string, string][])
        : []),
      ['コイン', `${r.score.coins}`],
      ['ニアミス', `${r.score.nearMisses}`],
      ['トリック', `${r.score.tricks}`],
      ['破壊', `${r.score.smashes}`],
      ['衝突', `${r.score.crashes}`],
      ['最大コンボ', `${r.score.maxCombo}`],
      ['プレイ得点', formatScore(r.final.points)],
      ['クリアボーナス', formatScore(r.final.clearBonus)],
      ['タイムボーナス', formatScore(r.final.timeBonus)],
    ];
    const body = q(s, 'tbody');
    body.replaceChildren(
      ...rows.map(([k, v]) => {
        const tr = document.createElement('tr');
        const th = document.createElement('th');
        th.textContent = k;
        const td = document.createElement('td');
        td.textContent = v;
        tr.append(th, td);
        return tr;
      }),
    );
  }
}
