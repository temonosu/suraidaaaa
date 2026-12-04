import { BoxGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createModelFactory } from '../../../../src/render/models/ModelFactory.ts';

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
});
