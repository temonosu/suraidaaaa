import type { SnowTuning } from '../../config/tuning.ts';

/**
 * 雪の起伏（REQ-SNOW-09。012 design「雪の起伏」）。見た目だけで、sim のコースは変えない。
 * three に依存しない純粋な関数。s は道に沿った距離（m）、x は横位置（m。道の中心が 0）。
 */

export type ReliefTuning = Pick<
  SnowTuning,
  | 'roadRelief'
  | 'roadReliefTilt'
  | 'reliefLength'
  | 'fieldRelief'
  | 'fieldReliefLength'
  | 'bankCrest'
  | 'bankWidth'
>;

const smoothstep = (a: number, b: number, x: number): number => {
  const u = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return u * u * (3 - 2 * u);
};

const hash1 = (n: number): number => {
  const x = Math.sin(n * 157.31 + 47.13) * 43758.5453;
  return x - Math.floor(x);
};

const hash2 = (i: number, j: number): number => {
  const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** 1次元の値ノイズ（0..1） */
function noise1(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash1(i);
  return a + (hash1(i + 1) - a) * u;
}

/** 2次元の値ノイズ（0..1） */
function noise2(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(i, j);
  const b = hash2(i + 1, j);
  const c = hash2(i, j + 1);
  const d = hash2(i + 1, j + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** 2段の1次元ノイズを −1..1 にしたもの */
function wave(s: number, length: number, offset: number): number {
  const l = Math.max(length, 1e-3);
  const n = (noise1(s / l + offset) + 0.5 * noise1(s / (0.43 * l) + offset + 17.3)) / 1.5;
  return 2 * n - 1;
}

/** 道路の雪のうねり（m。横の傾きを除いた分）。近くの路面の行の高さに使う */
export function roadReliefBase(s: number, t: ReliefTuning): number {
  return t.roadRelief * wave(s, t.reliefLength, 0);
}

/** 道路の雪の横の傾き（m/m） */
export function roadReliefTilt(s: number, t: ReliefTuning): number {
  return t.roadReliefTilt * wave(s, t.reliefLength, 531.7);
}

/** 道路の雪の起伏（m）。横位置 x に対して直線 */
export function roadRelief(s: number, x: number, t: ReliefTuning): number {
  return roadReliefBase(s, t) + roadReliefTilt(s, t) * x;
}

/** 道の外の吹きだまり（m、0 以上）。d は道の端からの距離（m） */
export function fieldRelief(s: number, x: number, d: number, t: ReliefTuning): number {
  const ramp = smoothstep(t.bankCrest, t.bankWidth + 2, d);
  if (ramp <= 0 || t.fieldRelief <= 0) return 0;
  const l = Math.max(t.fieldReliefLength, 1e-3);
  const n = (noise2(s / l, x / l) + 0.5 * noise2(s / (0.45 * l) + 9.1, x / (0.45 * l) + 3.7)) / 1.5;
  return t.fieldRelief * n * ramp;
}

/**
 * 遠くの道路の帯と同じく、道に沿って from + i × step の所の値を直線でつないだ道路の雪の起伏。
 * 近くの路面、ソリ、障害物はこれを使い、遠くの道路のメッシュと高さをぴったり合わせる
 */
export class RoadReliefSampler {
  private readonly t: ReliefTuning;
  private readonly from: number;
  private readonly step: number;
  private readonly bank: (s: number) => number;

  /** bank はカーブのバンクの横の傾き（m/m。011 REQ-COURSE-10）。横の傾きに足す */
  constructor(t: ReliefTuning, from: number, step: number, bank: (s: number) => number = () => 0) {
    this.t = t;
    this.from = from;
    this.step = step;
    this.bank = bank;
  }

  private lerp(s: number, f: (s: number, t: ReliefTuning) => number): number {
    const q = (s - this.from) / this.step;
    const i = Math.floor(q);
    const k = q - i;
    const s0 = this.from + i * this.step;
    const a = f(s0, this.t);
    return a + (f(s0 + this.step, this.t) - a) * k;
  }

  /** うねり（m） */
  base(s: number): number {
    return this.lerp(s, roadReliefBase);
  }

  /** 横の傾き（m/m） */
  tilt(s: number): number {
    return this.lerp(s, (q, t) => roadReliefTilt(q, t) + this.bank(q));
  }

  /** 横位置 x の起伏（m） */
  at(s: number, x: number): number {
    return this.base(s) + this.tilt(s) * x;
  }
}
