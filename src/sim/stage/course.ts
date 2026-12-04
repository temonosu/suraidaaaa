import type { CourseTuning } from '../../config/tuning.ts';

/** カーブの区間（011 design）。turn は曲がる角度（度）。正なら右 */
export interface CurveDef {
  readonly from: number;
  readonly to: number;
  readonly turn: number;
}

/** 坂の区間。rise は上る高さ（m）。負なら下り */
export interface SlopeDef {
  readonly from: number;
  readonly to: number;
  readonly rise: number;
}

/**
 * 陸橋・立体交差の区間（REQ-COURSE-11）。height は走る道を周りの地面より持ち上げる高さ（m）。
 * 正なら陸橋（下を横切る道を越える）、負なら立体交差（掘り下げて、上を横切る橋をくぐる）。
 * from から approach m かけて持ち上げ、to の approach m 手前から戻す。真ん中で道が横切る
 */
export interface LiftDef {
  readonly from: number;
  readonly to: number;
  readonly height: number;
  readonly approach: number;
}

/**
 * 道の分岐と合流の区間（REQ-COURSE-12）。from から approach m かけて道を左右に広げ、
 * 真ん中に幅 median m の分離帯を作って2本に分ける。to の approach m 手前から寄せて1本に戻す
 */
export interface ForkDef {
  readonly from: number;
  readonly to: number;
  readonly median: number;
  readonly approach: number;
}

export interface CourseDef {
  readonly curves: readonly CurveDef[];
  readonly slopes: readonly SlopeDef[];
  /** 省略時はなし */
  readonly lifts?: readonly LiftDef[];
  /** 省略時はなし */
  readonly forks?: readonly ForkDef[];
}

export const FLAT_COURSE: CourseDef = { curves: [], slopes: [] };

export class CourseDefError extends Error {}

/** 検証に使う上限（tuning の course の一部） */
export type CourseLimits = Pick<CourseTuning, 'maxGrade' | 'minRadius'> &
  Partial<Pick<CourseTuning, 'maxForkDrift'>> & {
    /** 道幅の半分（分岐で道が広がる速さの検証に使う。省略時は 0） */
    readonly laneHalf?: number;
  };

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/** 区間の進み具合 0..1 */
const progress = (s: number, from: number, to: number): number =>
  clamp((s - from) / (to - from), 0, 1);
/** smoothstep：両端で傾きが 0（REQ-COURSE-02） */
const smooth = (u: number): number => u * u * (3 - 2 * u);
/** smoothstep の傾き（u について） */
const smoothSlope = (u: number): number => 6 * u * (1 - u);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function readSpans<K extends 'turn' | 'rise'>(
  raw: unknown,
  name: string,
  key: K,
  length: number,
): { from: number; to: number; value: number }[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new CourseDefError(`course.${name} は配列で指定してください`);
  const spans = raw.map((r: unknown, i) => {
    const path = `course.${name}[${i}]`;
    if (!isObj(r)) throw new CourseDefError(`${path} はオブジェクトで指定してください`);
    const from = r['from'];
    const to = r['to'];
    const value = r[key];
    if (typeof from !== 'number' || typeof to !== 'number' || typeof value !== 'number') {
      throw new CourseDefError(`${path} の from・to・${key} は数値で指定してください`);
    }
    if (!(from >= 0 && to > from && to <= length)) {
      throw new CourseDefError(
        `${path} は 0 ≤ from < to ≤ ステージの長さ（${length}m）にしてください`,
      );
    }
    return { from, to, value };
  });
  for (let i = 1; i < spans.length; i++) {
    const prev = spans[i - 1] as (typeof spans)[number];
    const cur = spans[i] as (typeof spans)[number];
    if (cur.from < prev.to) {
      throw new CourseDefError(`course.${name}[${i}] が前の区間と重なっているか、順番が逆です`);
    }
  }
  return spans;
}

/** ステージ定義の course を検証して読む（REQ-COURSE-01）。省略時は平らな直線 */
export function parseCourse(raw: unknown, length: number, limits: CourseLimits): CourseDef {
  if (raw === undefined) return FLAT_COURSE;
  if (!isObj(raw)) throw new CourseDefError('course はオブジェクトで指定してください');
  const curves = readSpans(raw['curves'], 'curves', 'turn', length).map(
    ({ from, to, value }, i) => {
      const turn = Math.abs(value) * DEG;
      if (turn > 0 && (to - from) / (1.5 * turn) < limits.minRadius) {
        throw new CourseDefError(
          `course.curves[${i}] が急すぎます（最小半径 ${limits.minRadius}m。区間を長くするか角度を小さくしてください）`,
        );
      }
      return { from, to, turn: value };
    },
  );
  const slopes = readSpans(raw['slopes'], 'slopes', 'rise', length).map(
    ({ from, to, value }, i) => {
      if ((1.5 * Math.abs(value)) / (to - from) > limits.maxGrade) {
        throw new CourseDefError(
          `course.slopes[${i}] が急すぎます（最大勾配 ${limits.maxGrade * 100}%。区間を長くするか高さを小さくしてください）`,
        );
      }
      return { from, to, rise: value };
    },
  );
  const lifts = readLifts(raw['lifts'], length, limits);
  const forks = readForks(raw['forks'], length, limits, lifts);
  return {
    curves,
    slopes,
    ...(lifts.length > 0 ? { lifts } : {}),
    ...(forks.length > 0 ? { forks } : {}),
  };
}

function readForks(
  raw: unknown,
  length: number,
  limits: CourseLimits,
  lifts: readonly LiftDef[],
): ForkDef[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new CourseDefError('course.forks は配列で指定してください');
  const forks = raw.map((r: unknown, i): ForkDef => {
    const path = `course.forks[${i}]`;
    if (!isObj(r)) throw new CourseDefError(`${path} はオブジェクトで指定してください`);
    const { from, to, median, approach } = r;
    if (
      typeof from !== 'number' ||
      typeof to !== 'number' ||
      typeof median !== 'number' ||
      typeof approach !== 'number'
    ) {
      throw new CourseDefError(`${path} の from・to・median・approach は数値で指定してください`);
    }
    if (!(from >= 0 && to > from && to <= length)) {
      throw new CourseDefError(
        `${path} は 0 ≤ from < to ≤ ステージの長さ（${length}m）にしてください`,
      );
    }
    if (!(approach > 0 && 2 * approach < to - from)) {
      throw new CourseDefError(
        `${path} の approach は 0 より大きく、区間の長さの半分より短くしてください`,
      );
    }
    if (!(median > 0)) throw new CourseDefError(`${path} の median は 0 より大きくしてください`);
    const drift = (1.5 * ((limits.laneHalf ?? 0) + median / 2)) / approach;
    if (limits.maxForkDrift !== undefined && drift > limits.maxForkDrift) {
      throw new CourseDefError(
        `${path} の道の広がり方が急すぎます（上限 ${limits.maxForkDrift}m/m。approach を長くするか median を小さくしてください）`,
      );
    }
    if (lifts.some((k) => k.to > from && k.from < to)) {
      throw new CourseDefError(`${path} が陸橋・立体交差（course.lifts）と重なっています`);
    }
    return { from, to, median, approach };
  });
  for (let i = 1; i < forks.length; i++) {
    if ((forks[i] as ForkDef).from < (forks[i - 1] as ForkDef).to) {
      throw new CourseDefError(`course.forks[${i}] が前の区間と重なっているか、順番が逆です`);
    }
  }
  return forks;
}

/** 分岐の、分かれきったときの左右の道の中心の横位置（m） */
export function forkSpreadMax(k: ForkDef, laneHalf: number): number {
  return laneHalf + k.median / 2;
}

/**
 * 道の分岐で、左右の道の中心が道の中心線から離れている距離（m。REQ-COURSE-12）。分岐の外は 0。
 * 道の外の端の半分の幅は laneHalf + spread、分離帯の半分の幅は spread − laneHalf（0 以下なら分離帯なし）
 */
export function forkSpreadAt(c: CourseDef, s: number, laneHalf: number): number {
  for (const k of c.forks ?? []) {
    if (s <= k.from || s >= k.to) continue;
    const up = smooth(progress(s, k.from, k.from + k.approach));
    const down = smooth(progress(s, k.to - k.approach, k.to));
    return forkSpreadMax(k, laneHalf) * (up - down);
  }
  return 0;
}

/** 距離 s を含む分岐（なければ undefined） */
export function forkAt(c: CourseDef, s: number): ForkDef | undefined {
  return c.forks?.find((k) => s > k.from && s < k.to);
}

function readLifts(raw: unknown, length: number, limits: CourseLimits): LiftDef[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new CourseDefError('course.lifts は配列で指定してください');
  const lifts = raw.map((r: unknown, i): LiftDef => {
    const path = `course.lifts[${i}]`;
    if (!isObj(r)) throw new CourseDefError(`${path} はオブジェクトで指定してください`);
    const { from, to, height, approach } = r;
    if (
      typeof from !== 'number' ||
      typeof to !== 'number' ||
      typeof height !== 'number' ||
      typeof approach !== 'number'
    ) {
      throw new CourseDefError(`${path} の from・to・height・approach は数値で指定してください`);
    }
    if (!(from >= 0 && to > from && to <= length)) {
      throw new CourseDefError(
        `${path} は 0 ≤ from < to ≤ ステージの長さ（${length}m）にしてください`,
      );
    }
    if (!(approach > 0 && 2 * approach < to - from)) {
      throw new CourseDefError(
        `${path} の approach は 0 より大きく、区間の長さの半分より短くしてください`,
      );
    }
    if (height === 0) throw new CourseDefError(`${path} の height は 0 以外にしてください`);
    if ((1.5 * Math.abs(height)) / approach > limits.maxGrade) {
      throw new CourseDefError(
        `${path} の前後の坂が急すぎます（最大勾配 ${limits.maxGrade * 100}%。approach を長くするか高さを小さくしてください）`,
      );
    }
    return { from, to, height, approach };
  });
  for (let i = 1; i < lifts.length; i++) {
    if ((lifts[i] as LiftDef).from < (lifts[i - 1] as LiftDef).to) {
      throw new CourseDefError(`course.lifts[${i}] が前の区間と重なっているか、順番が逆です`);
    }
  }
  return lifts;
}

/** 陸橋・立体交差で、走る道を周りの地面より持ち上げている高さ（m。REQ-COURSE-11） */
export function liftAt(c: CourseDef, s: number): number {
  let h = 0;
  for (const k of c.lifts ?? []) {
    if (s <= k.from || s >= k.to) continue;
    const up = smooth(progress(s, k.from, k.from + k.approach));
    const down = smooth(progress(s, k.to - k.approach, k.to));
    h += k.height * (up - down);
  }
  return h;
}

/** 持ち上げの傾き（m/m） */
function liftGrade(c: CourseDef, s: number): number {
  let g = 0;
  for (const k of c.lifts ?? []) {
    if (s <= k.from || s >= k.to) continue;
    const a = k.approach;
    if (s < k.from + a) g += (k.height * smoothSlope(progress(s, k.from, k.from + a))) / a;
    if (s > k.to - a) g -= (k.height * smoothSlope(progress(s, k.to - a, k.to))) / a;
  }
  return g;
}

/** 持ち上げの曲がり具合（1/m） */
function liftCurvature(c: CourseDef, s: number): number {
  let q = 0;
  for (const k of c.lifts ?? []) {
    if (s <= k.from || s >= k.to) continue;
    const a = k.approach;
    if (s < k.from + a) q += (k.height * (6 - 12 * progress(s, k.from, k.from + a))) / (a * a);
    if (s > k.to - a) q -= (k.height * (6 - 12 * progress(s, k.to - a, k.to))) / (a * a);
  }
  return q;
}

/** 道の向き（rad）。0 で −Z 方向、正で右へ曲がる */
export function headingAt(c: CourseDef, s: number): number {
  let h = 0;
  for (const k of c.curves) h += k.turn * DEG * smooth(progress(s, k.from, k.to));
  return h;
}

/** 走る道の高さ（m）。陸橋・立体交差の持ち上げを含む（周りの地面は heightAt − liftAt） */
export function heightAt(c: CourseDef, s: number): number {
  let h = liftAt(c, s);
  for (const k of c.slopes) h += k.rise * smooth(progress(s, k.from, k.to));
  return h;
}

/** 勾配（高さの傾き）。正なら上り */
export function gradeAt(c: CourseDef, s: number): number {
  let g = liftGrade(c, s);
  for (const k of c.slopes) {
    if (s <= k.from || s >= k.to) continue;
    g += (k.rise * smoothSlope(progress(s, k.from, k.to))) / (k.to - k.from);
  }
  return g;
}

/** 道の向きの変わる速さ（rad/m）。正なら右へ曲がっている */
export function turnRateAt(c: CourseDef, s: number): number {
  let r = 0;
  for (const k of c.curves) {
    if (s <= k.from || s >= k.to) continue;
    r += (k.turn * DEG * smoothSlope(progress(s, k.from, k.to))) / (k.to - k.from);
  }
  return r;
}

/**
 * カーブのバンク（REQ-COURSE-10）：道路の横の傾き（m/m。横位置 x で高さ += 傾き × x）。
 * 曲がる速さに比例して内側を下げる。見た目だけで、sim は使わない
 */
export function bankAt(
  c: CourseDef,
  s: number,
  t: Pick<CourseTuning, 'bankGain' | 'maxBank'>,
): number {
  const angle = clamp(t.bankGain * turnRateAt(c, s), -t.maxBank, t.maxBank);
  return -Math.tan(angle);
}

/** 地面の高さの曲がり具合（高さの2階微分、1/m）。負なら坂の頂上のように上に凸（REQ-COURSE-09） */
export function curvatureAt(c: CourseDef, s: number): number {
  let k = liftCurvature(c, s);
  for (const sl of c.slopes) {
    if (s <= sl.from || s >= sl.to) continue;
    const len = sl.to - sl.from;
    const u = (s - sl.from) / len;
    k += (sl.rise * (6 - 12 * u)) / (len * len);
  }
  return k;
}

/** 坂による巡航速度の倍率（REQ-COURSE-03） */
export function cruiseFactor(grade: number, t: CourseTuning): number {
  return clamp(1 - grade * t.slopeCruiseGain, t.minCruiseFactor, t.maxCruiseFactor);
}

/** 道に沿った座標の、ワールドでの姿勢 */
export interface PathSample {
  /** 中心線の位置 */
  x: number;
  z: number;
  /** 地面の高さ */
  y: number;
  heading: number;
  grade: number;
}

/**
 * 道に沿った座標（距離 s、横位置、高さ）をワールド座標に変換する（011 design）。
 * 中心線を事前に計算しておき、線形補間する。three に依存しない。
 */
export class CoursePath {
  readonly course: CourseDef;
  readonly from: number;
  readonly to: number;
  private readonly step: number;
  private readonly xs: Float64Array;
  private readonly zs: Float64Array;

  constructor(course: CourseDef, from: number, to: number, step: number) {
    this.course = course;
    this.from = from;
    this.to = to;
    this.step = step;
    const n = Math.ceil((to - from) / step) + 1;
    this.xs = new Float64Array(n);
    this.zs = new Float64Array(n);
    // s = 0 の中心線が原点になるよう、0 から前後へ積分する
    const i0 = Math.round((0 - from) / step);
    for (let i = i0 + 1; i < n; i++) {
      const mid = headingAt(course, from + (i - 0.5) * step);
      this.xs[i] = (this.xs[i - 1] as number) + Math.sin(mid) * step;
      this.zs[i] = (this.zs[i - 1] as number) - Math.cos(mid) * step;
    }
    for (let i = i0 - 1; i >= 0; i--) {
      const mid = headingAt(course, from + (i + 0.5) * step);
      this.xs[i] = (this.xs[i + 1] as number) - Math.sin(mid) * step;
      this.zs[i] = (this.zs[i + 1] as number) + Math.cos(mid) * step;
    }
  }

  /** 中心線の位置・高さ・向き・勾配 */
  sample(s: number, out: PathSample = { x: 0, z: 0, y: 0, heading: 0, grade: 0 }): PathSample {
    const n = this.xs.length;
    const f = (s - this.from) / this.step;
    const i = clamp(Math.floor(f), 0, n - 2);
    const k = f - i;
    const x0 = this.xs[i] as number;
    const z0 = this.zs[i] as number;
    const x1 = this.xs[i + 1] as number;
    const z1 = this.zs[i + 1] as number;
    // 範囲外は、端の区間をそのまま伸ばす（k が 0..1 の外になる）
    out.x = x0 + (x1 - x0) * k;
    out.z = z0 + (z1 - z0) * k;
    out.y = heightAt(this.course, s);
    out.heading = headingAt(this.course, s);
    out.grade = gradeAt(this.course, s);
    return out;
  }

  /** 道に沿った座標 → ワールド座標。右向きは (cos θ, 0, sin θ) */
  toWorld(
    s: number,
    lateral: number,
    up: number,
    out: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 },
  ): { x: number; y: number; z: number } {
    const p = this.sample(s, scratch);
    out.x = p.x + lateral * Math.cos(p.heading);
    out.y = p.y + up;
    out.z = p.z + lateral * Math.sin(p.heading);
    return out;
  }
}

const scratch: PathSample = { x: 0, z: 0, y: 0, heading: 0, grade: 0 };
