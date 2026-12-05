import type { ScoreTuning } from '../config/tuning.ts';
import { comboMultiplier } from '../sim/scoring/scoring.ts';
import { formatScore, formatTime, toKmh } from './format.ts';

/** HUD に出す値 */
export interface HudState {
  readonly time: number;
  readonly speed: number;
  readonly points: number;
  readonly combo: number;
  /** 0..1 */
  readonly gauge: number;
  readonly boosting: boolean;
  /** 0..1 */
  readonly progress: number;
  /** 現在順位（1..totalRacers。013 REQ-RIVAL-08） */
  readonly place?: number;
  /** 総走者数（プレイヤー＋敵 NPC） */
  readonly totalRacers?: number;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent: HTMLElement,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  parent.appendChild(e);
  return e;
}

/** プレイ中の表示（REQ-FLOW-03）。値が変わったときだけ DOM を書き換える */
export class Hud {
  readonly root: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly time: HTMLElement;
  private readonly place: HTMLElement;
  private readonly score: HTMLElement;
  private readonly combo: HTMLElement;
  private readonly speed: HTMLElement;
  private readonly gauge: HTMLElement;
  private readonly gaugeBox: HTMLElement;
  private readonly last = new Map<HTMLElement, string>();
  private readonly tuning: ScoreTuning;

  constructor(parent: HTMLElement, tuning: ScoreTuning) {
    this.tuning = tuning;
    this.root = el('div', 'hud', parent);
    this.root.dataset['testid'] = 'hud';
    const progress = el('div', 'hud__progress', this.root);
    this.bar = el('div', 'hud__progress-bar', progress);
    const top = el('div', 'hud__top', this.root);
    this.time = el('div', 'hud__time', top);
    this.time.dataset['testid'] = 'hud-time';
    this.place = el('div', 'hud__place', top);
    this.place.dataset['testid'] = 'hud-place';
    this.score = el('div', 'hud__score', top);
    this.score.dataset['testid'] = 'hud-score';
    this.combo = el('div', 'hud__combo', this.root);
    const bottom = el('div', 'hud__bottom', this.root);
    this.speed = el('div', 'hud__speed', bottom);
    this.speed.dataset['testid'] = 'hud-speed';
    this.gaugeBox = el('div', 'hud__gauge', bottom);
    this.gauge = el('div', 'hud__gauge-fill', this.gaugeBox);
    this.setVisible(false);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  private text(e: HTMLElement, value: string): void {
    if (this.last.get(e) === value) return;
    this.last.set(e, value);
    e.textContent = value;
  }

  private style(e: HTMLElement, key: 'width' | 'transform', value: string): void {
    const k = `${key}:${value}`;
    if (this.last.get(e) === k) return;
    this.last.set(e, k);
    e.style[key] = value;
  }

  update(s: HudState): void {
    this.text(this.time, formatTime(s.time));
    this.text(
      this.place,
      s.place !== undefined && s.totalRacers !== undefined && s.totalRacers > 1
        ? `${s.place}/${s.totalRacers}`
        : '',
    );
    this.text(this.score, formatScore(s.points));
    this.text(this.speed, `${toKmh(s.speed)} km/h`);
    this.text(
      this.combo,
      s.combo >= 2 ? `×${s.combo} COMBO  ${comboMultiplier(s.combo, this.tuning).toFixed(1)}x` : '',
    );
    this.style(this.bar, 'transform', `scaleX(${Math.min(Math.max(s.progress, 0), 1).toFixed(3)})`);
    this.style(this.gauge, 'transform', `scaleX(${Math.min(Math.max(s.gauge, 0), 1).toFixed(3)})`);
    const glow = s.boosting
      ? 'hud__gauge hud__gauge--boost'
      : s.gauge > 0.85
        ? 'hud__gauge hud__gauge--full'
        : 'hud__gauge';
    if (this.gaugeBox.className !== glow) this.gaugeBox.className = glow;
  }
}
