import { Euler, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { ASSETS, type AssetId } from '../../config/assets.ts';
import type { Tuning } from '../../config/tuning.ts';
import {
  CoursePath,
  FLAT_COURSE,
  forkSpreadAt,
  gradeAt,
  headingAt,
} from '../../sim/stage/course.ts';
import type { InstancedModel, ModelFactory } from '../models/ModelFactory.ts';
import { buildSideLayout, isTurned, type Placement } from './sceneryLayout.ts';
import { CROSS_WIDTH, crossingAt, medianTop } from './CourseGround.ts';
import {
  HOUSE_VARIANTS,
  blockStreetsIn,
  houseVariant,
  tileKind,
  tileKindKey,
  type SideKind,
  type StreetBlock,
} from './town.ts';

/** 陸橋・立体交差を横切る道の中心から、背景を置かない範囲（道に沿った距離の半分。m） */
const CROSS_CLEAR = CROSS_WIDTH / 2 + 3;
/** 分離帯の生け垣1つの長さ（m）と、生け垣を置く分離帯の半分の幅の下限（m） */
const MEDIAN_HEDGE = 6;
const MEDIAN_HEDGE_FROM = 1.5;
/** 分離帯の生け垣の、分離帯の端からの距離（m） */
const MEDIAN_HEDGE_INSET = 0.6;
/** 分離帯の木の間隔（m）と、木を置く分離帯の半分の幅の下限（m） */
const MEDIAN_TREE = 12;
const MEDIAN_TREE_FROM = 2.5;

/** 背景を置くための、コースの情報（GameView から渡す） */
export interface SceneryGround {
  /** 横位置 x の道の外の地面の起伏（m。道の端の背景を地面に合わせる。011 REQ-COURSE-10、11） */
  readonly shift?: (s: number, x: number) => number;
  /** 道路の高さ（雪の起伏とバンク。m）。分離帯の上の背景に使う */
  readonly surface?: (s: number, x: number) => number;
}

interface Group {
  readonly model: InstancedModel;
  /** 使っているインスタンスの数（先頭から詰めて置く） */
  used: number;
}

/** 片側の種類としてありうるもの（インスタンスの数を決めるのに使う） */
function allSideKinds(): SideKind[] {
  const out: SideKind[] = [];
  for (const street of [false, true]) {
    for (const lot of ['houses', 'parking', 'park', 'shops'] as const) {
      for (const apartment of [-1, 0, 1, 2, 3]) {
        for (const vending of [-1, 8, 18, 24, 32]) out.push({ street, lot, apartment, vending });
      }
    }
  }
  return out;
}

/** 表示範囲を覆うタイル番号の範囲 [first, first + count) */
export function visibleTiles(
  distance: number,
  tileLength: number,
  behind: number,
  count: number,
): { first: number; count: number } {
  return { first: Math.floor((distance - behind) / tileLength), count };
}

/**
 * 長さ可変の背景（塀・生け垣・電線）を maxLength 以下に分ける（REQ-COURSE-05）。
 * カーブでも、まっすぐな部品が道にはみ出さないようにするため。
 */
export function splitLongPlacements(
  layout: readonly Placement[],
  maxLength: number,
  moduleLength: (id: AssetId) => number = () => 1,
): Placement[] {
  const out: Placement[] = [];
  for (const p of layout) {
    const len = p.length;
    if (len === undefined || !ASSETS[p.id].variableLength) {
      out.push(p);
      continue;
    }
    // 部品の長さ（glTF）に近い区間に分け、模様を引き伸ばさない（004 design の補足）
    const unit = moduleLength(p.id);
    const byModule = unit > 1 ? Math.max(1, Math.round(len / unit)) : 1;
    const n = Math.max(Math.ceil(len / maxLength), byModule);
    if (n === 1) {
      out.push(p);
      continue;
    }
    const piece = len / n;
    for (let k = 0; k < n; k++) {
      const offset = len / 2 - (k + 0.5) * piece;
      // 90 度回した部品（横道沿い）は横（x）に並べる。それ以外は、タイルの中で z が奥へ負なので、
      // 中心 p.z から手前（+）側の端を起点に並べる
      out.push(
        isTurned(p)
          ? { ...p, x: p.x + offset, length: piece }
          : { ...p, z: p.z + offset, length: piece },
      );
    }
  }
  return out;
}

/**
 * 道の両側の住宅街（REQ-STAGE-08〜10）。
 * タイルを使い回し、ソリの距離に合わせて z = -(番号 × タイルの長さ) へ並べ直す。
 * タイルの種類（town.ts）はタイル番号で決まり、並べ直すときにその種類の配置で埋める。
 */
export class Scenery {
  readonly objects: Object3D[] = [];
  private readonly groups = new Map<AssetId, Group>();
  private readonly tileCount: number;
  private readonly tuning: Tuning;
  /** タイル番号ごとに、どのスロットに置いたか（スロット = 番号 mod tileCount） */
  private readonly slotTile: number[];
  /** 片側の種類ごとの配置（左右と種類のキー → 分けた後の配置） */
  private readonly sideLayouts = new Map<string, Placement[]>();
  private readonly moduleLength: (id: AssetId) => number;
  private path: CoursePath;
  /** 横位置 x の道の外の地面の起伏（m。道の端の背景を地面に合わせる。011 REQ-COURSE-10） */
  private shift: (s: number, x: number) => number = () => 0;
  /** 横道を作らないタイル（陸橋・立体交差の区間。011 REQ-COURSE-11） */
  private blocked: StreetBlock | undefined;
  /** 陸橋・立体交差を横切る道の中心（道に沿った距離） */
  private crossings: number[] = [];
  /** 道の分岐で、道の端が外へ広がる分（m。011 REQ-COURSE-12） */
  private spread: (s: number) => number = () => 0;
  private surface: (s: number, x: number) => number = () => 0;
  /** 分離帯の生け垣と木（道の両側の背景とは別に持つ） */
  private readonly medianHedges: InstancedModel;
  private readonly medianTrees: InstancedModel;
  private readonly p = { x: 0, y: 0, z: 0 };
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler();
  private readonly v = new Vector3();
  private readonly sc = new Vector3();

  constructor(factory: ModelFactory, tuning: Tuning) {
    this.tuning = tuning;
    const { scenery } = tuning;
    this.tileCount = Math.ceil((scenery.fogFar + scenery.behind) / scenery.tileLength) + 1;
    this.slotTile = new Array<number>(this.tileCount).fill(Number.NaN);
    this.path = new CoursePath(FLAT_COURSE, -100, 100, 1);
    this.moduleLength = (id) => factory.moduleLength(id);
    // アセットごとの、スロット1つあたりの数 = 左右それぞれの種類の中で最も多い数の和。
    // 一軒家は種類（HOUSE_VARIANTS）に差し替えるので、どの種類も一軒家の数だけ用意する
    const perSlot = new Map<AssetId, number>();
    for (const side of [-1, 1] as const) {
      const most = new Map<AssetId, number>();
      for (const k of allSideKinds()) {
        const count = new Map<AssetId, number>();
        for (const p of this.sideLayout(side, k)) count.set(p.id, (count.get(p.id) ?? 0) + 1);
        for (const [id, n] of count) most.set(id, Math.max(most.get(id) ?? 0, n));
      }
      for (const [id, n] of most) perSlot.set(id, (perSlot.get(id) ?? 0) + n);
    }
    const houses = perSlot.get('env.house') ?? 0;
    for (const id of HOUSE_VARIANTS) perSlot.set(id, houses);
    for (const [id, n] of perSlot) {
      const model = factory.createInstanced(id, n * this.tileCount);
      this.objects.push(model.object);
      this.groups.set(id, { model, used: 0 });
    }
    // 分離帯の生け垣と木：表示範囲の長さ分（両側の生け垣、真ん中の木）
    const span = this.tileCount * scenery.tileLength;
    this.medianHedges = factory.createInstanced(
      'env.hedge',
      2 * Math.ceil(span / MEDIAN_HEDGE) + 2,
    );
    this.medianTrees = factory.createInstanced('env.tree', Math.ceil(span / MEDIAN_TREE) + 1);
    this.medianHedges.object.name = 'median:env.hedge';
    this.medianTrees.object.name = 'median:env.tree';
    this.objects.push(this.medianHedges.object, this.medianTrees.object);
    this.update(0);
  }

  /** 片側の種類の配置（長さ可変の部品は分けた後）。一度作ったら使い回す */
  private sideLayout(side: -1 | 1, k: SideKind): Placement[] {
    const key = `${side}:${tileKindKey({ left: k, right: k })}`;
    let layout = this.sideLayouts.get(key);
    if (!layout) {
      const { scenery, sled, course } = this.tuning;
      layout = splitLongPlacements(
        buildSideLayout(scenery.tileLength, sled.roadHalfWidth * 2, side, k, {
          width: scenery.streetWidth,
          length: scenery.streetLength,
        }),
        course.scenerySplit,
        this.moduleLength,
      );
      this.sideLayouts.set(key, layout);
    }
    return layout;
  }

  /** コースを切り替える（全部を並べ直す） */
  setPath(path: CoursePath, ground: SceneryGround = {}): void {
    this.path = path;
    this.shift = ground.shift ?? (() => 0);
    this.surface = ground.surface ?? (() => 0);
    const half = this.tuning.sled.roadHalfWidth;
    this.spread = path.course.forks ? (s) => forkSpreadAt(path.course, s, half) : () => 0;
    const lifts = path.course.lifts ?? [];
    // 陸橋・立体交差と道の分岐の区間には横道を作らない（REQ-COURSE-11、12）
    const spans = [...lifts, ...(path.course.forks ?? [])];
    this.blocked = spans.length > 0 ? blockStreetsIn(spans, this.tuning.scenery) : undefined;
    this.crossings = lifts.map(crossingAt);
    this.slotTile.fill(Number.NaN);
  }

  /**
   * ソリの距離に合わせて、表示範囲のタイルを並べる。
   * タイルが入れ替わったら、表示範囲の全タイルの配置をインスタンスの先頭から詰めて置き直し、
   * 使う数だけを描く（使わないインスタンスの頂点の処理をしない）
   */
  update(distance: number): void {
    const { tileLength, behind } = this.tuning.scenery;
    const { first } = visibleTiles(distance, tileLength, behind, this.tileCount);
    let changed = false;
    for (let tile = first; tile < first + this.tileCount; tile++) {
      const slot = ((tile % this.tileCount) + this.tileCount) % this.tileCount;
      if (this.slotTile[slot] === tile) continue;
      this.slotTile[slot] = tile;
      changed = true;
    }
    if (!changed) return;
    for (const g of this.groups.values()) g.used = 0;
    for (const tile of this.slotTile) if (Number.isFinite(tile)) this.placeTile(tile);
    for (const { model, used } of this.groups.values()) {
      model.setCount(used);
      model.commit();
    }
    this.placeMedian(first * tileLength, (first + this.tileCount) * tileLength);
  }

  /** 道の分岐の分離帯の上に、両端に沿って生け垣、真ん中に木を置く（011 REQ-COURSE-12） */
  private placeMedian(from: number, to: number): void {
    const half = this.tuning.sled.roadHalfWidth;
    const width = (s: number) => this.spread(s) - half;
    let hedges = 0;
    for (let s = Math.ceil(from / MEDIAN_HEDGE) * MEDIAN_HEDGE; s < to; s += MEDIAN_HEDGE) {
      const c = s + MEDIAN_HEDGE / 2;
      const m = Math.min(width(s), width(s + MEDIAN_HEDGE));
      if (m < MEDIAN_HEDGE_FROM) continue;
      for (const side of [-1, 1] as const) {
        if (hedges >= this.medianHedges.count) break;
        const x = side * (width(c) - MEDIAN_HEDGE_INSET);
        const world = this.path.toWorld(c, x, this.surface(c, x) + medianTop(x, width(c)), this.p);
        const pitch = Math.atan(gradeAt(this.path.course, c));
        // 分離帯の端が広がる・寄る向きに合わせて回す（段差に見えないように）
        const drift = (side * (width(s + MEDIAN_HEDGE) - width(s))) / MEDIAN_HEDGE;
        const yaw = -headingAt(this.path.course, c) - Math.atan(drift);
        this.m.compose(
          this.v.set(world.x, world.y, world.z),
          this.q.setFromEuler(this.e.set(pitch, yaw, 0, 'YXZ')),
          this.sc.set(1, 1, MEDIAN_HEDGE * Math.hypot(1, drift)),
        );
        this.medianHedges.setMatrix(hedges++, this.m);
      }
    }
    this.medianHedges.setCount(hedges);
    this.medianHedges.commit();
    let trees = 0;
    for (let s = Math.ceil(from / MEDIAN_TREE) * MEDIAN_TREE; s < to; s += MEDIAN_TREE) {
      if (width(s) < MEDIAN_TREE_FROM || trees >= this.medianTrees.count) continue;
      const world = this.path.toWorld(s, 0, this.surface(s, 0) + medianTop(0, width(s)), this.p);
      this.medianTrees.setTransform(trees++, world, -headingAt(this.path.course, s));
    }
    this.medianTrees.setCount(trees);
    this.medianTrees.commit();
  }

  /** タイル tile の種類の配置を置く。一軒家は家の種類に差し替える（REQ-STAGE-11） */
  private placeTile(tile: number): void {
    const tileStart = tile * this.tuning.scenery.tileLength;
    const kind = tileKind(tile, this.tuning.scenery, this.blocked);
    for (const [side, k] of [
      [-1, kind.left],
      [1, kind.right],
    ] as const) {
      let house = 0;
      let variant = -1;
      for (const p of this.sideLayout(side, k)) {
        // 陸橋・立体交差を横切る道の上には置かない
        const s = tileStart - p.z;
        if (this.crossings.some((c) => Math.abs(s - c) < CROSS_CLEAR)) continue;
        let id = p.id;
        if (id === 'env.house') {
          variant = houseVariant(tile, side, house++, variant);
          id = HOUSE_VARIANTS[variant] ?? id;
        }
        const group = this.groups.get(id);
        if (!group || group.used >= group.model.count) continue;
        // 色合いは元の一軒家だけに付ける（ほかの種類は glTF の色のまま）
        this.place(group.model, group.used++, p, tileStart, id === p.id);
      }
    }
  }

  private place(
    model: InstancedModel,
    index: number,
    p: Placement,
    tileStart: number,
    tinted = true,
  ): void {
    // タイル内の z（奥へ負）を、道に沿った距離に直してコースに乗せる（REQ-COURSE-05）
    const s = tileStart - p.z;
    // 道の分岐では、道の端が広がる分だけ外へずらす（REQ-COURSE-12）
    const x = p.x + Math.sign(p.x) * this.spread(s);
    const world = this.path.toWorld(s, x, (p.y ?? 0) + this.shift(s, x), this.p);
    const rotY = (p.rotationY ?? 0) - headingAt(this.path.course, s);
    if (tinted && p.tint !== undefined) model.setTint(index, p.tint);
    if (p.length === undefined) {
      model.setTransform(index, world, rotY);
      return;
    }
    // 塀・生け垣・電線は、坂に沿って前後に傾け、つなぎ目に段差ができないようにする。
    // 横道沿い（90 度回したもの）は道の横方向なので傾けない
    const pitch = isTurned(p) ? 0 : Math.atan(gradeAt(this.path.course, s));
    this.m.compose(
      this.v.set(world.x, world.y, world.z),
      this.q.setFromEuler(this.e.set(pitch, rotY, 0, 'YXZ')),
      this.sc.set(1, 1, p.length),
    );
    model.setMatrix(index, this.m);
  }
}
