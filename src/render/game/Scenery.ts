import type { Object3D } from 'three';
import type { AssetId } from '../../config/assets.ts';
import type { Tuning } from '../../config/tuning.ts';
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

  constructor(factory: ModelFactory, tuning: Tuning) {
    this.tuning = tuning;
    const { scenery, sled } = tuning;
    this.tileCount = Math.ceil((scenery.fogFar + scenery.behind) / scenery.tileLength) + 1;
    this.slotTile = new Array<number>(this.tileCount).fill(Number.NaN);
    const layout = buildTileLayout(scenery.tileLength, sled.roadHalfWidth * 2);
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
      const tileZ = -tile * tileLength;
      for (const { model, placements } of this.groups) {
        placements.forEach((p, i) => {
          model.setTransform(
            slot * placements.length + i,
            { x: p.x, y: p.y ?? 0, z: tileZ + p.z },
            p.rotationY ?? 0,
            p.length ?? 1,
          );
        });
      }
    }
    if (changed) for (const { model } of this.groups) model.commit();
  }
}
