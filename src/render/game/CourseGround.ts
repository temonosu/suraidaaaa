import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Material,
  type Object3D,
} from 'three';
import type { SnowTuning } from '../../config/tuning.ts';
import {
  forkSpreadAt,
  liftAt,
  type CourseDef,
  type CoursePath,
  type LiftDef,
} from '../../sim/stage/course.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';
import { bankHeight, bankJitter, bankOffsets } from '../snow/bank.ts';
import { fieldRelief, roadRelief } from '../snow/relief.ts';
import {
  blockStreetsIn,
  streetCut,
  streetRange,
  tileKind,
  type StreetBlock,
  type TownTuning,
} from './town.ts';

/**
 * 中心線に沿った帯状のジオメトリ（REQ-COURSE-05）。
 * 横幅は [-halfWidth, halfWidth]、`step` ごとに頂点を置く。法線は上向き。
 * relief を渡すと、頂点の高さに足す（012 REQ-SNOW-09 の道路の雪の起伏）。
 */
export function buildStripGeometry(
  path: CoursePath,
  from: number,
  to: number,
  step: number,
  /** 幅の半分（m）。道の分岐では距離 s ごとに変わる（REQ-COURSE-12） */
  halfWidth: number | ((s: number) => number),
  yOffset: number,
  relief?: (s: number, lateral: number) => number,
): BufferGeometry {
  const rows = Math.ceil((to - from) / step) + 1;
  const half = typeof halfWidth === 'number' ? () => halfWidth : halfWidth;
  const pos = new Float32Array(rows * 2 * 3);
  const uv = new Float32Array(rows * 2 * 2);
  // 道に沿った座標（横位置 m、距離 m）。雪の路面のシェーダーが使う（012）
  const track = new Float32Array(rows * 2 * 2);
  const p = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < rows; i++) {
    const s = Math.min(from + i * step, to);
    const w = half(s);
    for (const [k, lateral] of [
      [0, -w],
      [1, w],
    ] as const) {
      path.toWorld(s, lateral, yOffset + (relief ? relief(s, lateral) : 0), p);
      const o = (i * 2 + k) * 3;
      pos[o] = p.x;
      pos[o + 1] = p.y;
      pos[o + 2] = p.z;
      uv[(i * 2 + k) * 2] = k;
      uv[(i * 2 + k) * 2 + 1] = s;
      track[(i * 2 + k) * 2] = lateral;
      track[(i * 2 + k) * 2 + 1] = s;
    }
  }
  const index: number[] = [];
  for (let i = 0; i < rows - 1; i++) {
    const l0 = i * 2;
    const r0 = l0 + 1;
    const l1 = l0 + 2;
    const r1 = l0 + 3;
    // 上から見て反時計回り（法線が上向き）
    index.push(l0, r0, l1, r0, r1, l1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('track', new BufferAttribute(track, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * 道の外の雪の地面（REQ-SNOW-05）。道幅の外側だけに作り、両脇に土手を盛る。
 * 道の端の頂点は道路と同じ高さ（道路の雪の起伏を含む）。土手の外側には吹きだまりを盛る（REQ-SNOW-09）。
 * `track` 属性は buildStripGeometry と同じ。
 */
/** 擁壁のすぐ外の地面の列の、土手の外の端からの距離（m） */
const LIFT_STEP = 0.05;

export function buildBankedGround(
  path: CoursePath,
  from: number,
  to: number,
  step: number,
  roadHalfWidth: number,
  groundHalfWidth: number,
  t: SnowTuning,
  /** 横道の所で土手と道の外の雪を下げる割合（004 REQ-STAGE-09）。省略時は下げない */
  cut?: (s: number, side: -1 | 1) => number,
  /** カーブのバンクの横の傾き（m/m。011 REQ-COURSE-10）。省略時は傾けない */
  roll?: (s: number) => number,
  /** 陸橋・立体交差の持ち上げ（m。011 REQ-COURSE-11）。土手より外の地面を、この分だけ下げる */
  lift?: (s: number) => number,
  /** 道の分岐で、道の端が外へ広がる分（m。REQ-COURSE-12）。省略時は広がらない */
  spread?: (s: number) => number,
): BufferGeometry {
  const offsets = bankOffsets(t, roadHalfWidth, groundHalfWidth);
  // 陸橋・立体交差では、擁壁（土手の外の端）のすぐ外にも列を置き、地面の段差を垂直にする
  if (lift) {
    const w = t.bankWidth + LIFT_STEP;
    const i = offsets.findIndex((d) => d > w);
    if (i > 0) offsets.splice(i, 0, w);
  }
  // 左の外側から道の端へ、右の道の端から外側へ
  const cols: { lateral: number; d: number; side: -1 | 1 }[] = [
    ...offsets.map((d) => ({ lateral: -(roadHalfWidth + d), d, side: -1 as const })).reverse(),
    ...offsets.map((d) => ({ lateral: roadHalfWidth + d, d, side: 1 as const })),
  ];
  const n = cols.length;
  const rows = Math.ceil((to - from) / step) + 1;
  const pos = new Float32Array(rows * n * 3);
  const uv = new Float32Array(rows * n * 2);
  const track = new Float32Array(rows * n * 2);
  const p = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < rows; i++) {
    const s = Math.min(from + i * step, to);
    const jl = bankJitter(s, -1, t.bankJitter);
    const jr = bankJitter(s, 1, t.bankJitter);
    const keepL = cut ? 1 - cut(s, -1) : 1;
    const keepR = cut ? 1 - cut(s, 1) : 1;
    const w = roadHalfWidth + (spread ? spread(s) : 0);
    for (let k = 0; k < n; k++) {
      const c = cols[k];
      if (!c) continue;
      const lateral = c.side * (w + c.d);
      const edge = roadEdgeRelief(s, c.side, c.d, w, t, roll);
      const snow = bankHeight(c.d, c.side < 0 ? jl : jr, t) + fieldRelief(s, lateral, c.d, t);
      // 陸橋・立体交差では、土手（道の端から bankWidth まで）より外は周りの地面の高さ
      const drop = lift && c.d > t.bankWidth + 1e-6 ? -lift(s) : 0;
      const h = snow * (c.side < 0 ? keepL : keepR) + edge + drop;
      path.toWorld(s, lateral, h, p);
      const v = i * n + k;
      pos[v * 3] = p.x;
      pos[v * 3 + 1] = p.y;
      pos[v * 3 + 2] = p.z;
      uv[v * 2] = k / (n - 1);
      uv[v * 2 + 1] = s;
      track[v * 2] = lateral;
      track[v * 2 + 1] = s;
    }
  }
  const index: number[] = [];
  const half = n / 2;
  for (let i = 0; i < rows - 1; i++) {
    for (let k = 0; k < n - 1; k++) {
      if (k === half - 1) continue; // 道幅の内側（左の道の端から右の道の端）は作らない
      const a = i * n + k;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      index.push(a, b, c, b, d, c);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('track', new BufferAttribute(track, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * 道の端の道路の起伏（バンクを含む）を、道の端から bankWidth かけて 0 にしたもの
 * （地面、横道の路面、道の端の背景で共通）
 */
export function roadEdgeRelief(
  s: number,
  side: -1 | 1,
  d: number,
  roadHalfWidth: number,
  t: SnowTuning,
  roll?: (s: number) => number,
): number {
  const x = side * roadHalfWidth;
  const edge = roadRelief(s, x, t) + (roll ? roll(s) * x : 0);
  return edge * (1 - smooth01(d / t.bankWidth));
}

/** 横位置 lateral の、道の外の地面の起伏（雪の土手を除く。道幅の中は 0）。道の端の背景を地面に合わせるのに使う */
export function edgeGroundShift(
  s: number,
  lateral: number,
  roadHalfWidth: number,
  t: SnowTuning,
  roll?: (s: number) => number,
  /** 陸橋・立体交差の持ち上げ（011 REQ-COURSE-11）。土手より外は、周りの地面の高さ（−lift）にする */
  lift?: (s: number) => number,
): number {
  const d = Math.abs(lateral) - roadHalfWidth;
  if (d >= t.bankWidth) return lift ? -lift(s) : 0;
  if (d < 0) return 0;
  return roadEdgeRelief(s, lateral < 0 ? -1 : 1, d, roadHalfWidth, t, roll);
}

/** 横道の路面の、地面からの高さ（m） */
const STREET_LIFT = 0.02;
/** 横道の路面の、横方向の頂点の間隔（m） */
const STREET_STEP = 2;

/** 横道の路面の帯1本（道に沿った距離 [from, to]、側 side。drop は周りの地面の高さ（走る道からの差）） */
export interface StreetStrip {
  readonly from: number;
  readonly to: number;
  readonly side: -1 | 1;
  /** 走る道の端から帯を始める距離（m） */
  readonly start: number;
  readonly drop?: number;
}

/** 横道の路面の帯をまとめて1つのジオメトリにする。`track` 属性は buildStripGeometry と同じ */
export function buildStreetStrips(
  path: CoursePath,
  strips: readonly StreetStrip[],
  roadHalfWidth: number,
  length: number,
  t?: SnowTuning,
  roll?: (s: number) => number,
): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const track: number[] = [];
  const index: number[] = [];
  const p = { x: 0, y: 0, z: 0 };
  for (const r of strips) {
    const side = r.side;
    const span = Math.max(length - r.start, STREET_STEP);
    const cols = Math.max(1, Math.ceil(span / STREET_STEP));
    const base = pos.length / 3;
    for (let i = 0; i <= cols; i++) {
      const d = r.start + Math.min(i * STREET_STEP, span);
      const lateral = side * (roadHalfWidth + d);
      for (const s of [r.from, r.to]) {
        const edge = t ? roadEdgeRelief(s, side, d, roadHalfWidth, t, roll) : 0;
        path.toWorld(s, lateral, edge + (r.drop ?? 0) + STREET_LIFT, p);
        pos.push(p.x, p.y, p.z);
        uv.push(d / length, s);
        track.push(lateral, s);
      }
    }
    for (let i = 0; i < cols; i++) {
      const a = base + i * 2;
      // 上から見て反時計回り（法線が上向き）になるよう、側で向きを変える
      if (side > 0) index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      else index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('track', new BufferAttribute(new Float32Array(track), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * 横道の路面（004 REQ-STAGE-09）。範囲 [from, to] のタイルの横道ごとに、
 * 走る道の端から length m までの帯を作り、1つのジオメトリにまとめる。`track` 属性は buildStripGeometry と同じ
 */
export function buildSideStreets(
  path: CoursePath,
  from: number,
  to: number,
  roadHalfWidth: number,
  length: number,
  town: TownTuning,
  t?: SnowTuning,
  roll?: (s: number) => number,
  blocked?: StreetBlock,
): BufferGeometry {
  return buildStreetStrips(
    path,
    sideStreetStrips(from, to, town, blocked),
    roadHalfWidth,
    length,
    t,
    roll,
  );
}

/** 範囲 [from, to] のタイルの横道の帯 */
export function sideStreetStrips(
  from: number,
  to: number,
  town: TownTuning,
  blocked?: StreetBlock,
): StreetStrip[] {
  const out: StreetStrip[] = [];
  for (let n = Math.floor(from / town.tileLength); n * town.tileLength <= to; n++) {
    const kind = tileKind(n, town, blocked);
    const r = streetRange(n, town);
    if (r.from < from || r.to > to) continue;
    for (const side of [-1, 1] as const) {
      if ((side < 0 ? kind.left : kind.right).street) out.push({ ...r, side, start: 0 });
    }
  }
  return out;
}

/** 陸橋・立体交差で、走る道を横切る道の幅（m） */
export const CROSS_WIDTH = 5;

/** 陸橋・立体交差の、走る道を横切る道の中心（道に沿った距離） */
export function crossingAt(k: LiftDef): number {
  return (k.from + k.to) / 2;
}

/** 陸橋・立体交差を横切る道の所で、土手と道の外の雪を下げる割合（streetCut と同じ形） */
export function crossCut(s: number, lifts: readonly LiftDef[]): number {
  let cut = 0;
  for (const k of lifts) {
    const c = crossingAt(k);
    const from = c - CROSS_WIDTH / 2 - 0.5;
    const to = c + CROSS_WIDTH / 2 + 0.5;
    cut = Math.max(cut, smooth01(s - (from - 1)) * (1 - smooth01(s - to)));
  }
  return cut;
}

/** 陸橋・立体交差の擁壁・欄干などの色 */
const CONCRETE = 0x9a9b95;
/** 陸橋の下をくぐる道の入口（暗がり）の色 */
const PORTAL = 0x23272c;
/** 欄干の、走る道（陸橋）や周りの地面（立体交差）からの高さ（m） */
const PARAPET = 1.0;
/** 擁壁を作る、持ち上げの高さの下限（m） */
const MIN_WALL = 0.25;

/**
 * 陸橋・立体交差の構造物（REQ-COURSE-11）。
 * - 擁壁と欄干：道の端から edge m の所に、走る道と周りの地面の間を埋める壁を、高い方の 1m 上まで立てる
 * - 陸橋：横切る道の所の擁壁に、暗い入口（くぐる道）を付ける
 * - 立体交差：横切る道の所に、周りの地面の高さで走る道をまたぐ橋（桁と欄干）を架ける
 * 面の向きをそろえないので、両面で描くマテリアルを使う
 */
export function buildLiftStructures(
  path: CoursePath,
  course: CourseDef,
  roadHalfWidth: number,
  edge: number,
  step = 2,
): { concrete: BufferGeometry; portal: BufferGeometry } {
  const concrete: number[] = [];
  const portal: number[] = [];
  const p = { x: 0, y: 0, z: 0 };
  const at = (s: number, lateral: number, y: number): [number, number, number] => {
    path.toWorld(s, lateral, y, p);
    return [p.x, p.y, p.z];
  };
  const quad = (
    out: number[],
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
  ) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
  // 箱（道に沿った [s0, s1]、横 [x0, x1]、高さ [y0, y1]。高さは走る道から）
  const box = (
    out: number[],
    s0: number,
    s1: number,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
  ) => {
    const c = (s: number, x: number, y: number) => at(s, x, y);
    quad(out, c(s0, x0, y1), c(s0, x1, y1), c(s1, x1, y1), c(s1, x0, y1)); // 上
    quad(out, c(s0, x0, y0), c(s1, x0, y0), c(s1, x1, y0), c(s0, x1, y0)); // 下
    quad(out, c(s0, x0, y0), c(s0, x1, y0), c(s0, x1, y1), c(s0, x0, y1)); // 手前
    quad(out, c(s1, x0, y0), c(s1, x0, y1), c(s1, x1, y1), c(s1, x1, y0)); // 奥
    quad(out, c(s0, x0, y0), c(s0, x0, y1), c(s1, x0, y1), c(s1, x0, y0)); // 左
    quad(out, c(s0, x1, y0), c(s1, x1, y0), c(s1, x1, y1), c(s0, x1, y1)); // 右
  };
  const lifted = (s: number) => liftAt(course, s);
  for (const k of course.lifts ?? []) {
    const cross = crossingAt(k);
    for (const side of [-1, 1] as const) {
      const x = side * (roadHalfWidth + edge);
      for (let s = k.from; s < k.to; s += step) {
        const s1 = Math.min(s + step, k.to);
        const l0 = lifted(s);
        const l1 = lifted(s1);
        if (Math.abs(l0) < MIN_WALL && Math.abs(l1) < MIN_WALL) continue;
        // 走る道からの高さ：周りの地面は −lift。壁は低い方の少し下から、高い方の欄干の上まで
        const bottom = (l: number) => Math.min(0, -l) - 0.3;
        const top = (l: number) => Math.max(0, -l) + PARAPET;
        quad(
          concrete,
          at(s, x, bottom(l0)),
          at(s1, x, bottom(l1)),
          at(s1, x, top(l1)),
          at(s, x, top(l0)),
        );
      }
      if (k.height > 0) {
        // 陸橋の下をくぐる道の入口（擁壁の外の面に貼る）
        const xo = side * (roadHalfWidth + edge + 0.05);
        const y0 = -k.height;
        const y1 = Math.min(-k.height + 4, -0.6);
        const s0 = cross - CROSS_WIDTH / 2;
        const s1 = cross + CROSS_WIDTH / 2;
        quad(portal, at(s0, xo, y0), at(s1, xo, y0), at(s1, xo, y1), at(s0, xo, y1));
      }
    }
    if (k.height < 0) {
      // 立体交差：周りの地面の高さで走る道をまたぐ橋（桁と、両側の欄干）
      const top = -k.height + 0.15;
      const reach = roadHalfWidth + edge + 5;
      const half = CROSS_WIDTH / 2 + 1;
      box(concrete, cross - half, cross + half, -reach, reach, top - 0.9, top);
      for (const e of [-1, 1] as const) {
        const s0 = cross + e * half - (e > 0 ? 0.25 : 0);
        box(concrete, s0, s0 + 0.25, -reach, reach, top, top + PARAPET);
      }
    }
  }
  const make = (v: number[]) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
    g.computeVertexNormals();
    return g;
  };
  return { concrete: make(concrete), portal: make(portal) };
}

/** 0..1 の smoothstep */
function smooth01(x: number): number {
  const u = Math.min(Math.max(x, 0), 1);
  return u * u * (3 - 2 * u);
}

export function materialOf(factory: ModelFactory, id: string): Material {
  let found: Material | null = null;
  factory.create(id).traverse((n) => {
    if (!found && n instanceof Mesh) found = n.material as Material;
  });
  if (!found) throw new Error(`${id} のマテリアルが見つかりません`);
  return found;
}

/** 分離帯の縁石の、道路からの高さ（m） */
const MEDIAN_CURB = 0.25;
/** 分離帯の雪の、真ん中の盛り上がり（m。縁石の上から） */
const MEDIAN_MOUND = 0.35;
/** 分離帯の上面の、横の点（−1..1 の割合） */
const MEDIAN_COLS = [-1, -0.8, -0.45, 0, 0.45, 0.8, 1];

/** 分離帯の上面の、道路からの高さ（m）。x は中心からの横位置、m は半分の幅 */
export function medianTop(x: number, m: number): number {
  if (m <= 0) return MEDIAN_CURB;
  const u = Math.min(Math.abs(x) / m, 1);
  // 細い所（先端）では低く盛る
  return MEDIAN_CURB + MEDIAN_MOUND * Math.min(m / 3, 1) * (1 - u * u);
}

/**
 * 道の分岐の分離帯（REQ-COURSE-12）。分離帯の半分の幅 m(s) = 広がり − 道幅の半分 が 0 より大きい所に、
 * 雪を盛った上面（`track` 属性は buildStripGeometry と同じ）と、両側の縁石の面を作る。
 * relief は道路の高さ（雪の起伏とバンク）
 */
export function buildMedian(
  path: CoursePath,
  course: CourseDef,
  laneHalf: number,
  step: number,
  relief?: (s: number, lateral: number) => number,
): { top: BufferGeometry; curb: BufferGeometry } {
  const pos: number[] = [];
  const track: number[] = [];
  const index: number[] = [];
  const curb: number[] = [];
  const p = { x: 0, y: 0, z: 0 };
  const n = MEDIAN_COLS.length;
  const ground = (s: number, x: number): number => (relief ? relief(s, x) : 0);
  const at = (s: number, x: number, y: number): [number, number, number] => {
    path.toWorld(s, x, ground(s, x) + y, p);
    return [p.x, p.y, p.z];
  };
  for (const k of course.forks ?? []) {
    const halfOf = (s: number) => Math.max(forkSpreadAt(course, s, laneHalf) - laneHalf, 0);
    const rows: number[] = [];
    for (let s = k.from; s < k.to; s += step) rows.push(s);
    rows.push(k.to);
    for (let i = 0; i < rows.length - 1; i++) {
      const s0 = rows[i] as number;
      const s1 = rows[i + 1] as number;
      const m0 = halfOf(s0);
      const m1 = halfOf(s1);
      if (m0 <= 0 && m1 <= 0) continue;
      const base = pos.length / 3;
      for (const [s, m] of [
        [s0, m0],
        [s1, m1],
      ] as const) {
        for (const u of MEDIAN_COLS) {
          const x = u * m;
          pos.push(...at(s, x, medianTop(x, m)));
          track.push(x, s);
        }
      }
      for (let c = 0; c < n - 1; c++) {
        const a = base + c;
        const b = a + 1;
        const d = a + n;
        const e = d + 1;
        // 上から見て反時計回り（法線が上向き）
        index.push(a, b, d, b, e, d);
      }
      for (const side of [-1, 1] as const) {
        const a0 = at(s0, side * m0, -0.05);
        const a1 = at(s1, side * m1, -0.05);
        const b1 = at(s1, side * m1, MEDIAN_CURB);
        const b0 = at(s0, side * m0, MEDIAN_CURB);
        curb.push(...a0, ...a1, ...b1, ...a0, ...b1, ...b0);
      }
    }
  }
  const top = new BufferGeometry();
  top.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  top.setAttribute('uv', new BufferAttribute(new Float32Array(track.length), 2));
  top.setAttribute('track', new BufferAttribute(new Float32Array(track), 2));
  top.setIndex(index);
  top.computeVertexNormals();
  const curbGeometry = new BufferGeometry();
  curbGeometry.setAttribute('position', new BufferAttribute(new Float32Array(curb), 3));
  curbGeometry.computeVertexNormals();
  return { top, curb: curbGeometry };
}

export function roadReliefOf(
  t: SnowTuning,
  roll?: (s: number) => number,
): (s: number, lateral: number) => number {
  return (s, lateral) => roadRelief(s, lateral, t) + (roll ? roll(s) * lateral : 0);
}

/** 道路と地面（それぞれメッシュ1つ。NFR-COURSE-01） */
export class CourseGround {
  readonly objects: Object3D[];
  private readonly meshes: Mesh[];
  /** 陸橋・立体交差の構造物のマテリアル（このクラスで作ったもの） */
  private ownMaterials: Material[] = [];

  constructor(
    factory: ModelFactory,
    path: CoursePath,
    opts: {
      roadHalfWidth: number;
      groundHalfWidth: number;
      step: number;
      /** 雪の土手を盛る（012 REQ-SNOW-05）。省略時は平らな地面 */
      bank?: SnowTuning;
      /** 交差点と横道（004 REQ-STAGE-09）。省略時は横道を作らない */
      town?: TownTuning & { readonly streetLength: number };
      /** カーブのバンクの横の傾き（011 REQ-COURSE-10）。bank（雪の土手）があるときだけ使う */
      roll?: (s: number) => number;
    },
    /** 雪の路面などに差し替えるマテリアル（012）。省略時は仮アセットのマテリアル */
    materials?: { readonly road: Material; readonly ground: Material },
  ) {
    const town = opts.town;
    const lifts = path.course.lifts ?? [];
    const forks = path.course.forks ?? [];
    // 道の分岐で、道の端が外へ広がる分（REQ-COURSE-12）
    const spread =
      forks.length > 0
        ? (s: number) => forkSpreadAt(path.course, s, opts.roadHalfWidth)
        : undefined;
    const lift = lifts.length > 0 ? (s: number) => liftAt(path.course, s) : undefined;
    // 陸橋・立体交差の区間には横道を作らない（011 REQ-COURSE-11）
    // 道の分岐の区間にも作らない（REQ-COURSE-12）
    const blocked =
      town && lifts.length + forks.length > 0
        ? blockStreetsIn([...lifts, ...forks], town)
        : undefined;
    const cut =
      town || lifts.length > 0
        ? (s: number, side: -1 | 1) =>
            Math.max(town ? streetCut(s, side, town, blocked) : 0, crossCut(s, lifts))
        : undefined;
    const road = new Mesh(
      buildStripGeometry(
        path,
        path.from,
        path.to,
        opts.step,
        spread ? (s) => opts.roadHalfWidth + spread(s) : opts.roadHalfWidth,
        0,
        opts.bank ? roadReliefOf(opts.bank, opts.roll) : undefined,
      ),
      materials?.road ?? materialOf(factory, 'env.road'),
    );
    const ground = new Mesh(
      opts.bank
        ? buildBankedGround(
            path,
            path.from,
            path.to,
            opts.step,
            opts.roadHalfWidth,
            opts.groundHalfWidth,
            opts.bank,
            cut,
            opts.roll,
            lift,
            spread,
          )
        : buildStripGeometry(path, path.from, path.to, opts.step, opts.groundHalfWidth, -0.02),
      materials?.ground ?? materialOf(factory, 'env.snow-ground'),
    );
    this.meshes = [ground, road];
    // 陸橋・立体交差を横切る道（周りの地面の高さ。擁壁の外から延ばす）
    const edge = opts.bank?.bankWidth ?? 0;
    const crossStrips: StreetStrip[] = lifts.flatMap((k) => {
      const c = crossingAt(k);
      const r = {
        from: c - CROSS_WIDTH / 2,
        to: c + CROSS_WIDTH / 2,
        start: edge,
        drop: -k.height,
      };
      return [
        { ...r, side: -1 as const },
        { ...r, side: 1 as const },
      ];
    });
    if (town || crossStrips.length > 0) {
      const strips = [
        ...(town ? sideStreetStrips(path.from, path.to, town, blocked) : []),
        ...crossStrips,
      ];
      const streets = new Mesh(
        buildStreetStrips(
          path,
          strips,
          opts.roadHalfWidth,
          town?.streetLength ?? 48,
          opts.bank,
          opts.roll,
        ),
        materials?.road ?? materialOf(factory, 'env.road'),
      );
      this.meshes.push(streets);
    }
    const concrete = new MeshLambertMaterial({ color: CONCRETE, side: DoubleSide });
    this.ownMaterials.push(concrete);
    if (lifts.length > 0) {
      const g = buildLiftStructures(path, path.course, opts.roadHalfWidth, edge);
      const portal = new MeshBasicMaterial({ color: PORTAL, side: DoubleSide });
      this.ownMaterials.push(portal);
      this.meshes.push(new Mesh(g.concrete, concrete), new Mesh(g.portal, portal));
    }
    if (forks.length > 0) {
      // 道の分岐の分離帯（雪を盛った上面と縁石）
      const g = buildMedian(
        path,
        path.course,
        opts.roadHalfWidth,
        opts.step,
        opts.bank ? roadReliefOf(opts.bank, opts.roll) : undefined,
      );
      this.meshes.push(
        new Mesh(g.top, materials?.ground ?? materialOf(factory, 'env.snow-ground')),
        new Mesh(g.curb, concrete),
      );
    }
    this.objects = this.meshes;
  }

  dispose(): void {
    for (const m of this.meshes) m.geometry.dispose();
    for (const m of this.ownMaterials) m.dispose();
  }
}
