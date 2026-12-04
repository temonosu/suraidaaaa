import type { InstancedMesh } from 'three';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ASSETS } from '../../../../src/config/assets.ts';
import { tuning } from '../../../../src/config/tuning.ts';
import { EntityView } from '../../../../src/render/game/EntityView.ts';
import { visibleTiles } from '../../../../src/render/game/Scenery.ts';
import {
  buildTileLayout,
  ROAD_MARKINGS,
  SCENERY_HALF_WIDTH,
} from '../../../../src/render/game/sceneryLayout.ts';
import { createModelFactory } from '../../../../src/render/models/ModelFactory.ts';
import { CoursePath, FLAT_COURSE } from '../../../../src/sim/stage/course.ts';
import { createEntity } from '../../../../src/sim/stage/entity.ts';

const FLAT = new CoursePath(FLAT_COURSE, -100, 500, 1);

const factory = () => createModelFactory({ manifest: {}, loadGltf: vi.fn(), warn: vi.fn() });

describe('背景の配置', () => {
  it('[REQ-STAGE-08] 背景は道幅の外側にあり、当たり判定を持たない（路面標示を除く）', () => {
    const half = tuning.sled.roadHalfWidth;
    const layout = buildTileLayout(tuning.scenery.tileLength, half * 2);
    expect(layout.length).toBeGreaterThan(10);
    for (const p of layout) {
      if (ROAD_MARKINGS.has(p.id)) continue;
      const halfW = SCENERY_HALF_WIDTH[p.id];
      expect(halfW, p.id).toBeDefined();
      expect(Math.abs(p.x) - (halfW as number), p.id).toBeGreaterThanOrEqual(half);
      // 背景の電柱・自販機は sim に渡さないので、当たり判定は持たない
      expect(p.id.startsWith('env.') || ASSETS[p.id].category === 'obs').toBe(true);
    }
  });

  it('[REQ-STAGE-08] ソリの後方から見通しの奥まで、タイルが途切れずに並ぶ', () => {
    const { tileLength, behind, fogFar } = tuning.scenery;
    const count = Math.ceil((fogFar + behind) / tileLength) + 1;
    for (const distance of [0, 59.9, 60, 1234.5, 2850]) {
      const { first } = visibleTiles(distance, tileLength, behind, count);
      expect(first * tileLength).toBeLessThanOrEqual(distance - behind);
      expect((first + count) * tileLength).toBeGreaterThanOrEqual(distance + fogFar);
    }
  });
});

describe('配置物の描画', () => {
  const entities = [
    createEntity(0, 'obstacle', 'obs.car', 2, 50),
    createEntity(1, 'coin', 'pickup.coin', 0, 60),
    createEntity(2, 'coin', 'pickup.coin', 0, 64),
    createEntity(3, 'obstacle', 'obs.car', -2, 80),
    createEntity(4, 'goal', 'gimmick.goal-gate', 0, 100),
  ];

  it('[REQ-OBS-07] アセットごとに1つのインスタンス群を作り、全部を最初に並べる', () => {
    const view = new EntityView(factory(), entities, tuning, FLAT);
    expect(view.groupCount).toBe(3);
    expect(view.objects).toHaveLength(3);
    const cars = view.objects[0]?.children[0] as InstancedMesh;
    expect(cars.count).toBe(2);
    const m = new Matrix4();
    cars.getMatrixAt(1, m);
    expect(new Vector3().setFromMatrixPosition(m).toArray()).toEqual([-2, 0, -80]);
  });

  it('[REQ-OBS-04][REQ-OBS-05] 取得済みのコインは消え、衝突した障害物は跳ね飛んでから消える', () => {
    const list = entities.map((e) => ({ ...e }));
    const view = new EntityView(factory(), list, tuning, FLAT);
    const car = list[0] as (typeof list)[number];
    const coin = list[1] as (typeof list)[number];
    car.hit = true;
    car.hitTime = 1;
    coin.hit = true;
    view.handleEvent({ type: 'crash', entityId: 0, speedBefore: 40 }, 0);
    const m = new Matrix4();
    const pos = new Vector3();
    const scale = new Vector3();
    const carMesh = view.objects[0]?.children[0] as InstancedMesh;
    const coinMesh = view.objects[1]?.children[0] as InstancedMesh;

    view.update(50, 1.3);
    carMesh.getMatrixAt(0, m);
    m.decompose(pos, new Quaternion(), scale);
    expect(pos.y).toBeGreaterThan(0.5);
    expect(pos.z).toBeLessThan(-50);
    coinMesh.getMatrixAt(0, m);
    expect(new Vector3().setFromMatrixScale(m).length()).toBe(0);

    view.update(50, 1 + tuning.collision.knockDuration + 0.1);
    carMesh.getMatrixAt(0, m);
    expect(new Vector3().setFromMatrixScale(m).length()).toBe(0);
  });
});
