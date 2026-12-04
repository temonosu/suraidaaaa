import { Box3, Mesh, type Group, type MeshToonMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ASSET_IDS, type Size3 } from '../../../../src/config/assets.ts';
import { createModelFactory } from '../../../../src/render/models/ModelFactory.ts';

function factory(warn = vi.fn()) {
  return createModelFactory({
    manifest: {},
    loadGltf: () => Promise.reject(new Error('not used')),
    warn,
  });
}

function sizeOf(obj: Group): Size3 {
  const box = new Box3().setFromObject(obj);
  return [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
}

/** assets.md の「仮の形」の外寸（幅×高さ×奥行 m） */
const EXPECTED_SIZE: Partial<Record<(typeof ASSET_IDS)[number], Size3>> = {
  'obs.kei-truck': [1.5, 1.8, 3.4],
  'obs.car': [1.7, 1.5, 4.4],
  'obs.utility-pole': [0.34, 10, 0.34],
  'obs.vending-machine': [1.0, 1.8, 0.8],
  'obs.traffic-cone': [0.4, 0.7, 0.4],
  'obs.construction-sign': [1.2, 1.4, 0.4],
  'obs.trash-station': [1.2, 1.0, 1.0],
  'obs.bicycle': [0.6, 1.0, 1.7],
  'pickup.coin': [0.7, 0.7, 0.08],
  'pickup.fuel': [0.4, 0.6, 0.3],
  'gimmick.ramp': [3.0, 1.2, 4.0],
  'gimmick.boost-pad': [2.0, 0.05, 3.0],
  'gimmick.goal-gate': [8.5, 5.4, 0.5],
  'env.house': [7.6, 8, 8.6],
  'env.block-wall': [0.15, 1.5, 1],
};

describe('仮アセットの生成', () => {
  it('[REQ-SETUP-15] すべての ID でメッシュが返る', () => {
    const f = factory();
    for (const id of ASSET_IDS) {
      const obj = f.create(id) as Group;
      const meshes = obj.children.filter((c) => c instanceof Mesh);
      expect(meshes.length, id).toBeGreaterThan(0);
    }
  });

  it('[REQ-SETUP-15] 外寸が assets.md の値と一致する（誤差 1cm）', () => {
    const f = factory();
    for (const [id, expected] of Object.entries(EXPECTED_SIZE)) {
      const size = sizeOf(f.create(id) as Group);
      for (let i = 0; i < 3; i++) {
        const diff = Math.abs((size[i] ?? 0) - (expected[i] ?? 0));
        expect(diff, `${id} [${i}] = ${size[i]}`).toBeLessThanOrEqual(0.01 + 1e-6);
      }
    }
  });

  it('[REQ-SETUP-15] 原点は底面の中心（地面に置く物は y=0 から始まる）', () => {
    const f = factory();
    for (const id of ['obs.kei-truck', 'obs.car', 'obs.traffic-cone', 'pickup.coin'] as const) {
      const box = new Box3().setFromObject(f.create(id));
      expect(box.min.y, id).toBeCloseTo(0, 3);
      expect((box.min.x + box.max.x) / 2, id).toBeCloseTo(0, 3);
    }
  });

  it('[REQ-SETUP-15] 同じ色のパーツは1つのメッシュにまとまる', () => {
    const f = factory();
    // 軽トラは白（運転席と荷台）と赤（帯）の2色
    expect(f.create('obs.kei-truck').children).toHaveLength(2);
  });

  it('[REQ-SETUP-15] 長さを変えられるアセットは length で Z 方向に伸びる', () => {
    const f = factory();
    const wall = f.create('env.block-wall', { length: 12 });
    expect(sizeOf(wall as Group)[2]).toBeCloseTo(12, 3);
    // 長さを変えられないアセットは length を無視する
    expect(sizeOf(f.create('obs.car', { length: 12 }) as Group)[2]).toBeCloseTo(4.4, 3);
  });

  it('[REQ-SETUP-15] 未定義の ID にはマゼンタの箱を返し、警告を出す', () => {
    const warn = vi.fn();
    const obj = factory(warn).create('obs.ufo');
    const mesh = obj.children[0] as Mesh;
    expect((mesh.material as MeshToonMaterial).color.getHex()).toBe(0xff00ff);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('[REQ-SETUP-15] ジオメトリとマテリアルは共有する', () => {
    const f = factory();
    const a = f.create('obs.car').children[0] as Mesh;
    const b = f.create('obs.car').children[0] as Mesh;
    expect(a.geometry).toBe(b.geometry);
    expect(a.material).toBe(b.material);
  });
});
