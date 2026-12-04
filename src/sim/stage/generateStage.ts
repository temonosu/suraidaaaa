import type { AssetId } from '../../config/assets.ts';
import type { Tuning } from '../../config/tuning.ts';
import { createRng, type Rng } from '../random.ts';
import {
  cruiseFactor,
  forkAt,
  forkSpreadAt,
  forkSpreadMax,
  gradeAt,
  type ForkDef,
} from './course.ts';
import { createEntity, type Entity, type EntityKind } from './entity.ts';
import { footprint } from './footprint.ts';
import { segmentAt, type ObstacleAssetId, type SegmentDef, type StageDef } from './stageDef.ts';

/** 列（row）の記録。テストで抜け道を確かめるために返す */
export interface StageRow {
  readonly d: number;
  readonly gapCenter: number;
  readonly gapHalf: number;
  /** 列を置いた道の中心の横位置（ふつうの列は 0。分岐では ±広がり。011 REQ-COURSE-12） */
  readonly center: number;
  /** 分岐の左右の道（−1 / 1）。ふつうの列は 0 */
  readonly lane: -1 | 0 | 1;
  /** その列の障害物の横区間 [左端, 右端] */
  readonly blocked: readonly (readonly [number, number])[];
}

export interface GeneratedStage {
  /** 距離の昇順。id は添字と同じ */
  readonly entities: Entity[];
  readonly rows: readonly StageRow[];
}

/** 道の端に沿わせて置く障害物 */
const EDGE_ALIGNED: ReadonlySet<AssetId> = new Set<AssetId>([
  'obs.kei-truck',
  'obs.car',
  'obs.vending-machine',
]);

/** 障害物を置く場所の選び直しの上限 */
const MAX_TRIES = 8;
/** ジャンプ台と加速パネルを置く、列の手前の距離（m） */
const GIMMICK_LEAD = 6;
const MIN_COINS = 3;
const MAX_COINS = 5;
/** 分岐の「ごほうびの道」で障害物の確率に足す（もう片方は引く）値と、コインの確率に足す値（011 design） */
const FORK_OBSTACLE_BIAS = 0.15;
const FORK_COIN_BONUS = 0.3;

type Pending = { kind: EntityKind; asset: AssetId; x: number; d: number; rotY: 0 | 1 };

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/**
 * 列の障害物で塞がれていない横区間を返す（REQ-STAGE-04 の検査用）。
 * blocked は障害物の [左端, 右端]。
 */
export function freeIntervals(
  blocked: readonly (readonly [number, number])[],
  roadHalfWidth: number,
  center = 0,
): [number, number][] {
  const sorted = [...blocked].sort((a, b) => a[0] - b[0]);
  const free: [number, number][] = [];
  const lo = center - roadHalfWidth;
  const hi = center + roadHalfWidth;
  let left = lo;
  for (const [l, r] of sorted) {
    if (l > left) free.push([left, Math.min(l, hi)]);
    left = Math.max(left, r);
  }
  if (left < hi) free.push([left, hi]);
  return free.filter(([l, r]) => r > l);
}

/** 列の確率（分岐の左右の道で変える） */
type RowChances = Pick<SegmentDef, 'obstacleChance' | 'coinChance'>;

function placeObstacles(
  rng: Rng,
  seg: SegmentDef,
  d: number,
  gapCenter: number,
  gapHalf: number,
  roadHalf: number,
  out: Pending[],
  chances: RowChances = seg,
  center = 0,
): [number, number][] {
  const blocked: [number, number][] = [];
  if (rng.next() >= chances.obstacleChance) return blocked;
  const n = 1 + Math.floor(rng.next() * seg.maxObstacles);
  for (let i = 0; i < n; i++) {
    const asset = rng.pick<ObstacleAssetId>(seg.obstacles);
    if (!asset) break;
    const { halfW } = footprint(asset, 0);
    if (halfW * 2 > roadHalf * 2) continue;
    for (let tries = 0; tries < MAX_TRIES; tries++) {
      let x: number;
      if (EDGE_ALIGNED.has(asset)) {
        const side = rng.next() < 0.5 ? -1 : 1;
        x = side * (roadHalf - halfW);
      } else {
        x = rng.range(-roadHalf + halfW, roadHalf - halfW);
      }
      const l = x - halfW;
      const r = x + halfW;
      const hitsGap = r > gapCenter - gapHalf && l < gapCenter + gapHalf;
      const hitsOther = blocked.some(([bl, br]) => r > bl && l < br);
      if (hitsGap || hitsOther) continue;
      blocked.push([l + center, r + center]);
      out.push({ kind: 'obstacle', asset, x: x + center, d, rotY: 0 });
      break;
    }
  }
  return blocked;
}

/** 区間 [from, to] での、坂による巡航速度の倍率の最大値（1m 刻みで調べる） */
export function maxCruiseFactor(def: StageDef, from: number, to: number, t: Tuning): number {
  let f = 1;
  for (let s = from; s <= to; s += 1)
    f = Math.max(f, cruiseFactor(gradeAt(def.course, s), t.course));
  return f;
}

/**
 * ステージ全体の配置を生成する（REQ-STAGE-02〜07）。
 * 同じ定義と調整値からは、常に同じ結果になる。
 */
export function generateStage(def: StageDef, t: Tuning): GeneratedStage {
  const rng = createRng(def.seed);
  const roadHalf = t.sled.roadHalfWidth;
  const gapHalf = t.sled.halfWidth + t.stage.gapMargin;
  const limitGap = Math.max(roadHalf - gapHalf, 0);
  const pending: Pending[] = [];
  const rows: StageRow[] = [];
  // 横位置を道の内側に収める（REQ-STAGE-07）。x は道の中心からの位置
  const inside = (x: number, asset: AssetId): number => {
    const { halfW } = footprint(asset, 0);
    return clamp(x, -roadHalf + halfW, roadHalf - halfW);
  };

  /** 1本の道の、1つの列を置く。gapCenter は道の中心からの位置。新しい隙間の位置を返す */
  const placeRow = (
    rowSeg: SegmentDef,
    d: number,
    spacing: number,
    prevGap: number,
    center: number,
    lane: -1 | 0 | 1,
    chances: RowChances,
  ): number => {
    const cruise = rowSeg.cruiseSpeed * maxCruiseFactor(def, d - spacing, d, t);
    const reach = t.sled.maxLateralSpeed * t.stage.reachFactor * (spacing / cruise);
    const gapCenter = clamp(prevGap + (rng.next() * 2 - 1) * reach, -limitGap, limitGap);
    const blocked = placeObstacles(
      rng,
      rowSeg,
      d,
      gapCenter,
      gapHalf,
      roadHalf,
      pending,
      chances,
      center,
    );
    rows.push({ d, gapCenter: gapCenter + center, gapHalf, center, lane, blocked });

    // 隙間の中に取得物・ギミックを置く（REQ-STAGE-06）
    // 分岐では、置く距離での道の中心に合わせる（広げる・寄せる所にかかる取得物のため。011 REQ-COURSE-12）
    const at = (asset: AssetId, dd: number): number =>
      (lane === 0 ? center : lane * forkSpreadAt(def.course, dd, roadHalf)) +
      inside(gapCenter, asset);
    if (rng.next() < rowSeg.rampChance) {
      pending.push({
        kind: 'ramp',
        asset: 'gimmick.ramp',
        x: at('gimmick.ramp', d - GIMMICK_LEAD),
        d: d - GIMMICK_LEAD,
        rotY: 0,
      });
    } else if (rng.next() < rowSeg.boostPadChance) {
      pending.push({
        kind: 'boostPad',
        asset: 'gimmick.boost-pad',
        x: at('gimmick.boost-pad', d - GIMMICK_LEAD),
        d: d - GIMMICK_LEAD,
        rotY: 0,
      });
    }
    if (rng.next() < chances.coinChance) {
      const n = MIN_COINS + Math.floor(rng.next() * (MAX_COINS - MIN_COINS + 1));
      for (let i = 0; i < n; i++) {
        pending.push({
          kind: 'coin',
          asset: 'pickup.coin',
          x: at('pickup.coin', d + (i - (n - 1) / 2) * t.stage.coinSpacing),
          d: d + (i - (n - 1) / 2) * t.stage.coinSpacing,
          rotY: 0,
        });
      }
    }
    if (rng.next() < rowSeg.fuelChance) {
      // 列と列の中間（障害物のない場所）に置く
      pending.push({
        kind: 'fuel',
        asset: 'pickup.fuel',
        x: at('pickup.fuel', d + rowSeg.rowSpacing[0] / 2),
        d: d + rowSeg.rowSpacing[0] / 2,
        rotY: 0,
      });
    }
    return gapCenter;
  };

  let gapCenter = 0;
  let prevD = t.stage.startClear;
  // 道の分岐（011 REQ-COURSE-12）：左右の道の隙間の位置と、前の列の距離
  let fork: ForkDef | undefined;
  let laneGap: [number, number] = [0, 0];
  let lanePrevD = 0;
  let reward: -1 | 1 = 1;
  let d = t.stage.startClear;
  const end = def.length - t.stage.goalClear;
  for (;;) {
    const seg = segmentAt(def, d);
    const spacing = rng.range(seg.rowSpacing[0], seg.rowSpacing[1]);
    d += spacing;
    if (d >= end) break;
    const rowSeg = segmentAt(def, d);
    const k = forkAt(def.course, d);
    if (!k) {
      // 前の列から、この列までに横に動ける距離（REQ-STAGE-04）。坂で速くなる分を反映する（011）
      gapCenter = placeRow(rowSeg, d, d - prevD, gapCenter, 0, 0, rowSeg);
      prevD = d;
      continue;
    }
    // 広げる・寄せる区間には列を置かない
    const full0 = k.from + k.approach;
    const full1 = k.to - k.approach;
    if (d <= full0 || d >= full1) continue;
    if (fork !== k) {
      // 分かれきった所で、左右の道の隙間を道の中心から始める。片方を「ごほうびの道」にする
      fork = k;
      laneGap = [0, 0];
      lanePrevD = full0;
      reward = rng.next() < 0.5 ? -1 : 1;
    }
    const spread = forkSpreadMax(k, roadHalf);
    for (const lane of [-1, 1] as const) {
      const bonus = lane === reward ? 1 : -1;
      const chances: RowChances = {
        obstacleChance: clamp(rowSeg.obstacleChance + bonus * FORK_OBSTACLE_BIAS, 0, 1),
        coinChance: clamp(rowSeg.coinChance + (bonus > 0 ? FORK_COIN_BONUS : 0), 0, 1),
      };
      const i = lane < 0 ? 0 : 1;
      laneGap[i] = placeRow(rowSeg, d, d - lanePrevD, laneGap[i], lane * spread, lane, chances);
    }
    lanePrevD = d;
    // 合流したあとの隙間は、どちらの道からも届くよう、道の中心から始める
    gapCenter = 0;
    prevD = full1 + k.approach;
  }

  pending.push({ kind: 'goal', asset: 'gimmick.goal-gate', x: 0, d: def.length, rotY: 0 });
  // 安定ソートで距離順に並べ、id を振る
  const entities = pending
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.d - b.p.d || a.i - b.i)
    .map(({ p }, id) => createEntity(id, p.kind, p.asset, p.x, p.d, p.rotY));
  return { entities, rows };
}
