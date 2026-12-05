import type { Phase } from '../core/flow.ts';
import type { FinalScore } from '../sim/scoring/finalScore.ts';
import type { ScoreState } from '../sim/scoring/scoring.ts';
import { formatScore, formatTime } from './format.ts';
import type { BestRecord } from './storage.ts';

export interface ResultView {
  readonly time: number;
  readonly final: FinalScore;
  readonly score: ScoreState;
  readonly newBest: boolean;
  /** 最終順位（1..totalRacers。013 REQ-RIVAL-08） */
  readonly place?: number;
  readonly totalRacers?: number;
}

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
 * すべて文字だけの DOM で、操作はスワイプで行う（ボタンは置かない。REQ-FLOW-10）。
 */
export class GameScreens {
  private readonly screens: Record<Exclude<Phase, 'playing'>, HTMLElement>;
  private readonly countdown: HTMLElement;

  constructor(parent: HTMLElement, gameName: string) {
    const title = screen(
      parent,
      'title',
      `<h1 class="title__name"></h1>
       <p class="title__stage"></p>
       <p class="title__best"></p>
       <p class="hint hint--blink">← 左右にスワイプしてスタート →</p>`,
    );
    q(title, '.title__name').textContent = gameName;
    this.screens = {
      title,
      countdown: screen(parent, 'countdown', `<div class="countdown__num"></div>`),
      goal: screen(parent, 'goal', `<div class="goal__text">GOAL!</div>`),
      result: screen(
        parent,
        'result',
        `<div class="result__rank"></div>
         <p class="result__new" hidden>NEW BEST!</p>
         <p class="result__total"></p>
         <p class="result__time"></p>
         <table class="result__table"><tbody></tbody></table>
         <p class="hint hint--split"><span>← タイトル</span><span>リトライ →</span></p>`,
      ),
      paused: screen(
        parent,
        'paused',
        `<p class="paused__title">一時停止中</p><p class="hint hint--blink">スワイプで再開</p>`,
      ),
    };
    this.countdown = q(this.screens.countdown, '.countdown__num');
  }

  show(phase: Phase): void {
    for (const [name, e] of Object.entries(this.screens)) e.hidden = name !== phase;
  }

  setTitle(stageName: string, best: BestRecord | null): void {
    const t = this.screens.title;
    q(t, '.title__stage').textContent = stageName;
    q(t, '.title__best').textContent = best
      ? `BEST  ${formatScore(best.score)}（${best.rank}）  ${formatTime(best.time)}`
      : 'BEST  ―';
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
