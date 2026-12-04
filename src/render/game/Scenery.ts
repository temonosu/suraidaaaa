import { Euler, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { ASSETS, type AssetId } from '../../config/assets.ts';
import type { Tuning } from '../../config/tuning.ts';
import { CoursePath, FLAT_COURSE, gradeAt, headingAt } from '../../sim/stage/course.ts';
import type { InstancedModel, ModelFactory } from '../models/ModelFactory.ts';
import { buildTileLayout, type Placement } from './sceneryLayout.ts';

interface Group {
  readonly model: InstancedModel;
  readonly placements: readonly Placement[];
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
      // タイルの中では z が奥へ負。中心 p.z から手前（+）側の端を起点に並べる
      out.push({ ...p, z: p.z + len / 2 - (k + 0.5) * piece, length: piece });
    }
  }
  return out;
}

/**
 * 道の両側の住宅街（REQ-STAGE-08）。
 * タイルを使い回し、ソリの距離に合わせて z = -(番号 × タイルの長さ) へ並べ直す。
 */
export class Scenery {
  readonly objects: Object3D[] = [];
  private readonly groups: Group[] = [];
  private readonly tileCount: number;
  private readonly tuning: Tuning;
  /** タイル番号ごとに、どのスロットに置いたか（スロット = 番号 mod tileCount） */
  private readonly slotTile: number[];
  private path: CoursePath;
  private readonly p = { x: 0, y: 0, z: 0 };
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler();
  private readonly v = new Vector3();
  private readonly sc = new Vector3();

  constructor(factory: ModelFactory, tuning: Tuning) {
    this.tuning = tuning;
    const { scenery, sled } = tuning;
    this.tileCount = Math.ceil((scenery.fogFar + scenery.behind) / scenery.tileLength) + 1;
    this.slotTile = new Array<number>(this.tileCount).fill(Number.NaN);
    this.path = new CoursePath(FLAT_COURSE, -100, 100, 1);
    const layout = splitLongPlacements(
      buildTileLayout(scenery.tileLength, sled.roadHalfWidth * 2),
      tuning.course.scenerySplit,
      (id) => factory.moduleLength(id),
    );
    const byId = new Map<AssetId, Placement[]>();
    for (const p of layout) byId.set(p.id, [...(byId.get(p.id) ?? []), p]);
    for (const [id, placements] of byId) {
      const model = factory.createInstanced(id, placements.length * this.tileCount);
      this.objects.push(model.object);
      this.groups.push({ model, placements });
      placements.forEach((p, i) => {
        if (p.tint === undefined) return;
        for (let t = 0; t < this.tileCount; t++) model.setTint(t * placements.length + i, p.tint);
      });
    }
    this.update(0);
  }

  /** コースを切り替える（全部を並べ直す） */
  setPath(path: CoursePath): void {
    this.path = path;
    this.slotTile.fill(Number.NaN);
  }

  /** ソリの距離に合わせて、表示範囲のタイルを並べる */
  update(distance: number): void {
    const { tileLength, behind } = this.tuning.scenery;
    const { first } = visibleTiles(distance, tileLength, behind, this.tileCount);
    let changed = false;
    for (let tile = first; tile < first + this.tileCount; tile++) {
      const slot = ((tile % this.tileCount) + this.tileCount) % this.tileCount;
      if (this.slotTile[slot] === tile) continue;
      this.slotTile[slot] = tile;
      changed = true;
      const tileStart = tile * tileLength;
      for (const { model, placements } of this.groups) {
        placements.forEach((p, i) => {
          // タイル内の z（奥へ負）を、道に沿った距離に直してコースに乗せる（REQ-COURSE-05）
          const s = tileStart - p.z;
          const world = this.path.toWorld(s, p.x, p.y ?? 0, this.p);
          const rotY = (p.rotationY ?? 0) - headingAt(this.path.course, s);
          const index = slot * placements.length + i;
          if (p.length === undefined) {
            model.setTransform(index, world, rotY);
            return;
          }
          // 塀・生け垣・電線は、坂に沿って前後に傾け、つなぎ目に段差ができないようにする
          const pitch = Math.atan(gradeAt(this.path.course, s));
          this.m.compose(
            this.v.set(world.x, world.y, world.z),
            this.q.setFromEuler(this.e.set(pitch, rotY, 0, 'YXZ')),
            this.sc.set(1, 1, p.length),
          );
          model.setMatrix(index, this.m);
        });
      }
    }
    if (changed) for (const { model } of this.groups) model.commit();
  }
}
