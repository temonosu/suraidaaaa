import { BufferAttribute, BufferGeometry, Mesh, type Material, type Object3D } from 'three';
import type { SnowTuning } from '../../config/tuning.ts';
import type { CoursePath } from '../../sim/stage/course.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';
import { bankHeight, bankJitter, bankOffsets } from '../snow/bank.ts';
import { fieldRelief, roadRelief } from '../snow/relief.ts';
import { streetCut, streetRange, tileKind, type TownTuning } from './town.ts';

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
  halfWidth: number,
  yOffset: number,
  relief?: (s: number, lateral: number) => number,
): BufferGeometry {
  const rows = Math.ceil((to - from) / step) + 1;
  const pos = new Float32Array(rows * 2 * 3);
  const uv = new Float32Array(rows * 2 * 2);
  // 道に沿った座標（横位置 m、距離 m）。雪の路面のシェーダーが使う（012）
  const track = new Float32Array(rows * 2 * 2);
  const p = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < rows; i++) {
    const s = Math.min(from + i * step, to);
    for (const [k, lateral] of [
      [0, -halfWidth],
      [1, halfWidth],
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
): BufferGeometry {
  const offsets = bankOffsets(t, roadHalfWidth, groundHalfWidth);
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
    for (let k = 0; k < n; k++) {
      const c = cols[k];
      if (!c) continue;
      const edge = roadEdgeRelief(s, c.side, c.d, roadHalfWidth, t, roll);
      const snow = bankHeight(c.d, c.side < 0 ? jl : jr, t) + fieldRelief(s, c.lateral, c.d, t);
      const h = snow * (c.side < 0 ? keepL : keepR) + edge;
      path.toWorld(s, c.lateral, h, p);
      const v = i * n + k;
      pos[v * 3] = p.x;
      pos[v * 3 + 1] = p.y;
      pos[v * 3 + 2] = p.z;
      uv[v * 2] = k / (n - 1);
      uv[v * 2 + 1] = s;
      track[v * 2] = c.lateral;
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
): number {
  const d = Math.abs(lateral) - roadHalfWidth;
  if (d < 0 || d >= t.bankWidth) return 0;
  return roadEdgeRelief(s, lateral < 0 ? -1 : 1, d, roadHalfWidth, t, roll);
}

/** 横道の路面の、地面からの高さ（m） */
const STREET_LIFT = 0.02;
/** 横道の路面の、横方向の頂点の間隔（m） */
const STREET_STEP = 2;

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
): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const track: number[] = [];
  const index: number[] = [];
  const p = { x: 0, y: 0, z: 0 };
  const cols = Math.max(1, Math.ceil(length / STREET_STEP));
  for (let n = Math.floor(from / town.tileLength); n * town.tileLength <= to; n++) {
    const kind = tileKind(n, town);
    const r = streetRange(n, town);
    if (r.from < from || r.to > to) continue;
    for (const side of [-1, 1] as const) {
      if (!(side < 0 ? kind.left : kind.right).street) continue;
      const base = pos.length / 3;
      for (let i = 0; i <= cols; i++) {
        const d = Math.min(i * STREET_STEP, length);
        const lateral = side * (roadHalfWidth + d);
        for (const s of [r.from, r.to]) {
          const y = (t ? roadEdgeRelief(s, side, d, roadHalfWidth, t, roll) : 0) + STREET_LIFT;
          path.toWorld(s, lateral, y, p);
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
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('track', new BufferAttribute(new Float32Array(track), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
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

function roadReliefOf(
  t: SnowTuning,
  roll?: (s: number) => number,
): (s: number, lateral: number) => number {
  return (s, lateral) => roadRelief(s, lateral, t) + (roll ? roll(s) * lateral : 0);
}

/** 道路と地面（それぞれメッシュ1つ。NFR-COURSE-01） */
export class CourseGround {
  readonly objects: Object3D[];
  private readonly meshes: Mesh[];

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
    const road = new Mesh(
      buildStripGeometry(
        path,
        path.from,
        path.to,
        opts.step,
        opts.roadHalfWidth,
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
            town ? (s, side) => streetCut(s, side, town) : undefined,
            opts.roll,
          )
        : buildStripGeometry(path, path.from, path.to, opts.step, opts.groundHalfWidth, -0.02),
      materials?.ground ?? materialOf(factory, 'env.snow-ground'),
    );
    this.meshes = [ground, road];
    if (town) {
      const streets = new Mesh(
        buildSideStreets(
          path,
          path.from,
          path.to,
          opts.roadHalfWidth,
          town.streetLength,
          town,
          opts.bank,
          opts.roll,
        ),
        materials?.road ?? materialOf(factory, 'env.road'),
      );
      this.meshes.push(streets);
    }
    this.objects = this.meshes;
  }

  dispose(): void {
    for (const m of this.meshes) m.geometry.dispose();
  }
}
