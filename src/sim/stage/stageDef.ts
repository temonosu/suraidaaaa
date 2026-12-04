import { ASSETS, isAssetId, type AssetId } from '../../config/assets.ts';
import { tuning } from '../../config/tuning.ts';
import { parseCourse, type CourseDef, type CourseLimits } from './course.ts';

export type ObstacleAssetId = Extract<AssetId, `obs.${string}`>;

/** 区間の定義（004 design） */
export interface SegmentDef {
  readonly from: number;
  readonly to: number;
  readonly cruiseSpeed: number;
  readonly rowSpacing: readonly [number, number];
  readonly obstacleChance: number;
  readonly maxObstacles: number;
  readonly obstacles: Readonly<Partial<Record<ObstacleAssetId, number>>>;
  readonly coinChance: number;
  readonly fuelChance: number;
  readonly rampChance: number;
  readonly boostPadChance: number;
}

/** ステージ定義（REQ-STAGE-01） */
export interface StageDef {
  readonly id: string;
  readonly name: string;
  readonly seed: number;
  readonly length: number;
  readonly parTime: number;
  readonly rank: { readonly S: number; readonly A: number; readonly B: number };
  readonly segments: readonly SegmentDef[];
  /** カーブと坂（011）。省略時は平らな直線 */
  readonly course: CourseDef;
}

export class StageDefError extends Error {}
export { CourseDefError } from './course.ts';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function num(o: Obj, key: string, path: string, min = -Infinity): number {
  const v = o[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new StageDefError(`${path}.${key} は数値で指定してください`);
  }
  if (v < min) throw new StageDefError(`${path}.${key} は ${min} 以上にしてください（${v}）`);
  return v;
}

function str(o: Obj, key: string, path: string): string {
  const v = o[key];
  if (typeof v !== 'string' || v.length === 0) {
    throw new StageDefError(`${path}.${key} は空でない文字列で指定してください`);
  }
  return v;
}

function chance(o: Obj, key: string, path: string): number {
  const v = num(o, key, path, 0);
  if (v > 1) throw new StageDefError(`${path}.${key} は 0〜1 で指定してください（${v}）`);
  return v;
}

function parseSegment(raw: unknown, i: number): SegmentDef {
  const path = `segments[${i}]`;
  if (!isObj(raw)) throw new StageDefError(`${path} はオブジェクトで指定してください`);
  const spacing = raw['rowSpacing'];
  if (
    !Array.isArray(spacing) ||
    spacing.length !== 2 ||
    !spacing.every((v) => typeof v === 'number' && v > 0) ||
    (spacing[0] as number) > (spacing[1] as number)
  ) {
    throw new StageDefError(`${path}.rowSpacing は [最小, 最大] の正の数で指定してください`);
  }
  const obstaclesRaw = raw['obstacles'];
  if (!isObj(obstaclesRaw))
    throw new StageDefError(`${path}.obstacles はオブジェクトで指定してください`);
  const obstacles: Partial<Record<ObstacleAssetId, number>> = {};
  for (const [id, w] of Object.entries(obstaclesRaw)) {
    if (!isAssetId(id) || ASSETS[id].category !== 'obs') {
      throw new StageDefError(`${path}.obstacles に障害物でない ID があります: ${id}`);
    }
    if (typeof w !== 'number' || w < 0) {
      throw new StageDefError(`${path}.obstacles.${id} の重みは 0 以上の数値にしてください`);
    }
    obstacles[id as ObstacleAssetId] = w;
  }
  const from = num(raw, 'from', path, 0);
  const to = num(raw, 'to', path, 0);
  if (to <= from) throw new StageDefError(`${path} の to は from より大きくしてください`);
  return {
    from,
    to,
    cruiseSpeed: num(raw, 'cruiseSpeed', path, 1),
    rowSpacing: [spacing[0] as number, spacing[1] as number],
    obstacleChance: chance(raw, 'obstacleChance', path),
    maxObstacles: Math.floor(num(raw, 'maxObstacles', path, 0)),
    obstacles,
    coinChance: chance(raw, 'coinChance', path),
    fuelChance: chance(raw, 'fuelChance', path),
    rampChance: chance(raw, 'rampChance', path),
    boostPadChance: chance(raw, 'boostPadChance', path),
  };
}

/** JSON から読んだ値を検証してステージ定義にする（REQ-STAGE-01） */
export function parseStageDef(
  raw: unknown,
  limits: CourseLimits = { ...tuning.course, laneHalf: tuning.sled.roadHalfWidth },
): StageDef {
  if (!isObj(raw)) throw new StageDefError('ステージ定義はオブジェクトで指定してください');
  const length = num(raw, 'length', 'stage', 0);
  if (length <= 0) throw new StageDefError('stage.length は 0 より大きくしてください');
  const rank = raw['rank'];
  if (!isObj(rank)) throw new StageDefError('stage.rank を指定してください');
  const S = num(rank, 'S', 'rank');
  const A = num(rank, 'A', 'rank');
  const B = num(rank, 'B', 'rank');
  if (!(S >= A && A >= B)) throw new StageDefError('rank は S ≥ A ≥ B にしてください');
  const segsRaw = raw['segments'];
  if (!Array.isArray(segsRaw) || segsRaw.length === 0) {
    throw new StageDefError('stage.segments を1つ以上指定してください');
  }
  const segments = segsRaw.map(parseSegment);
  let prev = 0;
  for (const [i, s] of segments.entries()) {
    if (s.from !== prev) {
      throw new StageDefError(
        `segments[${i}] の from（${s.from}）は前の区間の to（${prev}）と一致させてください（重なりや隙間は不可）`,
      );
    }
    prev = s.to;
  }
  if (prev < length)
    throw new StageDefError(`区間がステージの終わり（${length}m）まで届いていません`);
  return {
    id: str(raw, 'id', 'stage'),
    name: str(raw, 'name', 'stage'),
    seed: Math.floor(num(raw, 'seed', 'stage')),
    length,
    parTime: num(raw, 'parTime', 'stage', 0),
    rank: { S, A, B },
    segments,
    course: parseCourse(raw['course'], length, limits),
  };
}

/** その距離が属する区間（範囲外なら最初か最後の区間） */
export function segmentAt(stage: StageDef, distance: number): SegmentDef {
  const segs = stage.segments;
  for (const s of segs) if (distance < s.to) return s;
  return segs[segs.length - 1] as SegmentDef;
}
