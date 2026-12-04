import { BoxGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  createModelFactory,
  normalizeLengthParts,
} from '../../../../src/render/models/ModelFactory.ts';

function fakeGltf(): Group {
  const root = new Group();
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: 0x123456 }));
  mesh.position.set(0, 0.5, 0);
  root.add(mesh);
  return root;
}

describe('ModelFactory（glTF への差し替え）', () => {
  it('[REQ-SETUP-16] manifest にある ID は glTF を使い、ない ID は仮アセットを使う', async () => {
    const loadGltf = vi.fn(() => Promise.resolve(fakeGltf()));
    const f = createModelFactory({
      manifest: { 'obs.car': '/assets/models/obs.car.glb' },
      loadGltf,
      warn: vi.fn(),
    });
    await f.preload(['obs.car', 'obs.kei-truck']);

    expect(loadGltf).toHaveBeenCalledOnce();
    expect(loadGltf).toHaveBeenCalledWith('/assets/models/obs.car.glb');
    expect(f.isGltf('obs.car')).toBe(true);
    expect(f.isGltf('obs.kei-truck')).toBe(false);

    const car = f.create('obs.car').children[0] as Mesh;
    expect((car.material as MeshBasicMaterial).color.getHex()).toBe(0x123456);
    // ワールド変換はジオメトリに焼き込まれる
    car.geometry.computeBoundingBox();
    expect(car.geometry.boundingBox?.min.y).toBeCloseTo(0);
  });

  it('[REQ-SETUP-16] 読み込みに失敗したら仮アセットに戻し、警告を出す', async () => {
    const warn = vi.fn();
    const f = createModelFactory({
      manifest: { 'obs.car': '/assets/models/obs.car.glb' },
      loadGltf: () => Promise.reject(new Error('404')),
      warn,
    });
    await expect(f.preload(['obs.car'])).resolves.toBeUndefined();
    expect(f.isGltf('obs.car')).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
    expect(f.create('obs.car').children.length).toBeGreaterThan(0);
  });

  it('[REQ-SETUP-16] glTF のアセットもインスタンス化できる', async () => {
    const f = createModelFactory({
      manifest: { 'obs.car': '/x.glb' },
      loadGltf: () => Promise.resolve(fakeGltf()),
      warn: vi.fn(),
    });
    await f.preload(['obs.car']);
    const inst = f.createInstanced('obs.car', 3);
    expect(inst.object.children[0]).toBeInstanceOf(InstancedMesh);
    expect((inst.object.children[0] as InstancedMesh).count).toBe(3);
  });
});

describe('ModelFactory（インスタンス化）', () => {
  it('色ごとに InstancedMesh を作り、位置・回転・長さを設定できる', () => {
    const f = createModelFactory({ manifest: {}, loadGltf: vi.fn(), warn: vi.fn() });
    const inst = f.createInstanced('obs.kei-truck', 4);
    expect(inst.object.children).toHaveLength(2);
    inst.setTransform(2, { x: 1, y: 0, z: -5 }, Math.PI / 2, 3);
    inst.commit();
    const mesh = inst.object.children[0] as InstancedMesh;
    const m = new Group().matrix;
    mesh.getMatrixAt(2, m);
    expect(m.elements[12]).toBeCloseTo(1);
    expect(m.elements[14]).toBeCloseTo(-5);
  });

  it('色合いを付けると、ほかのインスタンスは白（元の色のまま）になる', () => {
    const f = createModelFactory({ manifest: {}, loadGltf: vi.fn(), warn: vi.fn() });
    const inst = f.createInstanced('env.house', 3);
    inst.setTint(1, 0xff0000);
    const mesh = inst.object.children[0] as InstancedMesh;
    const c = new MeshBasicMaterial().color;
    mesh.getColorAt(0, c);
    expect(c.getHex()).toBe(0xffffff);
    mesh.getColorAt(1, c);
    expect(c.getHex()).toBe(0xff0000);
  });

  it('[REQ-SETUP-16] 長さ方向が X で作られた長さ可変の glTF は、Z 方向・長さ 1 に揃える', () => {
    // 本番の塀と同じ形：幅 4m（X）× 高さ 1.5m × 厚さ 0.2m、手前に寄った原点
    const g = new BoxGeometry(4, 1.5, 0.2).translate(0, 0.75, 0.3);
    const length = normalizeLengthParts([g]);
    expect(length).toBeCloseTo(4);
    const box = g.boundingBox;
    expect(box?.max.z).toBeCloseTo(0.5);
    expect(box?.min.z).toBeCloseTo(-0.5);
    // 厚さは X に移り、底面は地面のまま
    expect((box?.max.x ?? 0) - (box?.min.x ?? 0)).toBeCloseTo(0.2);
    expect(box?.min.y).toBeCloseTo(0);
  });

  it('[REQ-SETUP-16] 長さ可変の glTF は部品の長さを返し、それ以外と仮アセットは 1', async () => {
    const wall = (): Group => {
      const root = new Group();
      root.add(new Mesh(new BoxGeometry(4, 1.5, 0.2), new MeshBasicMaterial()));
      return root;
    };
    const f = createModelFactory({
      manifest: { 'env.block-wall': '/w.glb', 'obs.car': '/c.glb' },
      loadGltf: (url) => Promise.resolve(url === '/w.glb' ? wall() : fakeGltf()),
      warn: vi.fn(),
    });
    await f.preload(['env.block-wall', 'obs.car', 'env.hedge']);
    expect(f.moduleLength('env.block-wall')).toBeCloseTo(4);
    expect(f.moduleLength('obs.car')).toBe(1);
    expect(f.moduleLength('env.hedge')).toBe(1);
  });
});
