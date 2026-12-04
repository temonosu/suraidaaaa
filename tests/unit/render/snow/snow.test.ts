import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Material,
  type Object3D,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { carveRate } from '../../../../src/render/fx/intensity.ts';
import { createModelFactory } from '../../../../src/render/models/ModelFactory.ts';
import {
  hasSnowCover,
  snowAmount,
  snowCoverDecorator,
  SnowUniforms,
} from '../../../../src/render/snow/snowCover.ts';
import { sampleTrail, TrailPoints } from '../../../../src/render/snow/trail.ts';

const t = tuning.snow;

function firstMaterial(o: Object3D): Material {
  let found: Material | null = null;
  o.traverse((n) => {
    if (!found && n instanceof Mesh) found = n.material as Material;
  });
  if (!found) throw new Error('no material');
  return found;
}

describe('上向きの面の雪', () => {
  it('[REQ-SNOW-01] 上を向いた面ほど雪が多く、横向きと下向きには積もらない', () => {
    expect(snowAmount(1, t)).toBeCloseTo(t.cover);
    expect(snowAmount(0, t)).toBe(0);
    expect(snowAmount(-1, t)).toBe(0);
    let prev = 0;
    for (let up = -1; up <= 1.0001; up += 0.05) {
      const a = snowAmount(up, t);
      expect(a).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = a;
    }
  });

  it('[REQ-SNOW-01] 背景と障害物だけが対象で、ソリ・取得物・ギミック・道路は対象外', () => {
    expect(hasSnowCover('env.house')).toBe(true);
    expect(hasSnowCover('env.block-wall')).toBe(true);
    expect(hasSnowCover('obs.kei-truck')).toBe(true);
    for (const id of [
      'player.sled',
      'player.rider',
      'pickup.coin',
      'gimmick.ramp',
      'gimmick.goal-gate',
      'env.road',
      'env.snow-ground',
    ] as const) {
      expect(hasSnowCover(id)).toBe(false);
    }
  });

  it('[REQ-SNOW-01] 対象のアセットだけマテリアルを複製して雪を足し、共有のマテリアルとソリは変えない', async () => {
    const snow = new SnowUniforms(t);
    const f = createModelFactory({
      manifest: {},
      loadGltf: vi.fn(),
      warn: vi.fn(),
      decorate: snowCoverDecorator(snow),
    });
    const plain = createModelFactory({ manifest: {}, loadGltf: vi.fn(), warn: vi.fn() });
    await f.preload([]);
    const wall = firstMaterial(f.create('env.block-wall'));
    expect(wall.customProgramCacheKey()).toBe('snow-cover');
    // 同じアセットでは同じ複製を使い回す
    expect(firstMaterial(f.create('env.block-wall'))).toBe(wall);
    const sled = firstMaterial(f.create('player.sled'));
    expect(sled.customProgramCacheKey()).not.toBe('snow-cover');
    expect(firstMaterial(plain.create('player.sled')).customProgramCacheKey()).not.toBe(
      'snow-cover',
    );
  });

  it('[REQ-SNOW-01] glTF のアセットにも効く', async () => {
    const snow = new SnowUniforms(t);
    const root = new Group();
    root.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
    const f = createModelFactory({
      manifest: { 'env.house': '/h.glb' },
      loadGltf: () => Promise.resolve(root),
      warn: vi.fn(),
      decorate: snowCoverDecorator(snow),
    });
    await f.preload(['env.house']);
    expect(firstMaterial(f.createInstanced('env.house', 2).object).customProgramCacheKey()).toBe(
      'snow-cover',
    );
  });
});

describe('ソリの跡', () => {
  it('[REQ-SNOW-03] 間隔ごとに点を足し、長さより後ろは捨てる', () => {
    const tr = new TrailPoints(0.5, 10);
    for (let s = 0; s <= 30; s += 0.1) tr.update(s, 0, true);
    expect(tr.count).toBeGreaterThan(15);
    expect(tr.count).toBeLessThanOrEqual(tr.capacity);
    expect(tr.at(0).s).toBeGreaterThanOrEqual(30 - 10 - 1e-9);
    for (let i = 1; i < tr.count; i++) {
      expect(tr.at(i).s - tr.at(i - 1).s).toBeGreaterThanOrEqual(0.5 - 1e-9);
    }
  });

  it('[REQ-SNOW-03] 空中の間は点を足さず、着地した点から新しい線にする', () => {
    const tr = new TrailPoints(0.5, 50);
    for (let s = 0; s <= 5; s += 0.1) tr.update(s, 0, true);
    const before = tr.count;
    for (let s = 5.1; s <= 15; s += 0.1) tr.update(s, 1, false);
    expect(tr.count).toBe(before);
    tr.update(15.1, 1, true);
    expect(tr.count).toBe(before + 1);
    expect(tr.at(tr.count - 1).brk).toBe(true);
    tr.update(15.7, 1, true);
    expect(tr.at(tr.count - 1).brk).toBe(false);
  });

  it('[REQ-SNOW-03] clear と、距離が戻ったとき（新しいプレイ）に消える', () => {
    const tr = new TrailPoints(0.5, 50);
    for (let s = 0; s <= 5; s += 0.1) tr.update(s, 0, true);
    tr.clear();
    expect(tr.count).toBe(0);
    for (let s = 0; s <= 5; s += 0.1) tr.update(s, 0, true);
    tr.update(0, 0, true);
    expect(tr.count).toBe(1);
  });
});

describe('曲がるときの雪煙', () => {
  const max = tuning.sled.maxLateralSpeed;
  const min = t.carveMinRatio;
  it('[REQ-SNOW-04] 空中と、横の速さが小さいときは出ない', () => {
    expect(carveRate(max, max, true, min)).toBe(0);
    expect(carveRate(0, max, false, min)).toBe(0);
    expect(carveRate(max * min * 0.9, max, false, min)).toBe(0);
  });

  it('[REQ-SNOW-04] 横の速さに対して単調に増え、最高速度で 1。向きによらない', () => {
    let prev = 0;
    for (let v = 0; v <= max * 1.5; v += 0.5) {
      const r = carveRate(v, max, false, min);
      expect(r).toBeGreaterThanOrEqual(prev);
      expect(carveRate(-v, max, false, min)).toBeCloseTo(r);
      prev = r;
    }
    expect(carveRate(max, max, false, min)).toBeCloseTo(1);
  });
});

describe('ソリの溝の表', () => {
  const N = 48;
  const run = (
    points: TrailPoints,
    nowS: number,
    nowX: number,
    grounded: boolean,
    from: number,
  ) => {
    const out = new Float32Array(N * 2);
    sampleTrail(points, nowS, nowX, grounded, from, 0.2, out);
    const at = (s: number) => {
      const i = Math.round((s - from) / 0.2);
      return { x: out[i * 2] as number, w: out[i * 2 + 1] as number };
    };
    return at;
  };

  it('[REQ-SNOW-03] 点の間を補間し、最新の点から今の位置までつなぐ', () => {
    const p = new TrailPoints(1, 20);
    p.update(0, 0, true);
    p.update(1, 1, true);
    p.update(2, 1, true);
    const at = run(p, 3, 3, true, -5);
    expect(at(0.6).x).toBeCloseTo(0.6, 5);
    expect(at(0.6).w).toBe(1);
    expect(at(1.6).x).toBeCloseTo(1, 5);
    // 最新の点（2）から今の位置（3）まで
    expect(at(2.6).x).toBeCloseTo(2.2, 5);
    expect(at(2.6).w).toBe(1);
    // 記録より前と、今より先は重み 0
    expect(at(-1).w).toBe(0);
    expect(at(3.6).w).toBe(0);
  });

  it('[REQ-SNOW-03] 空中の間と、空中にいる今は、溝が途切れる', () => {
    const p = new TrailPoints(1, 20);
    p.update(0, 0, true);
    p.update(1, 0, true);
    p.update(2, 0, false);
    p.update(3, 0, false);
    p.update(4, 0, true);
    p.update(5, 0, true);
    let at = run(p, 5.5, 0, true, -1);
    expect(at(0.4).w).toBeGreaterThan(0);
    expect(at(2.4).w).toBe(0);
    expect(at(4.4).w).toBe(1);
    expect(at(5.4).w).toBe(1);
    p.update(6, 0, false);
    at = run(p, 6, 0, false, -1);
    expect(at(5.4).w).toBe(0);
  });

  it('[REQ-SNOW-03] 後ろの端では重みが下がる', () => {
    const p = new TrailPoints(0.5, 20);
    for (let s = 0; s <= 12; s += 0.5) p.update(s, 0, true);
    const from = 12 - 0.2 * (N - 1);
    const at = run(p, 12, 0, true, from);
    expect(at(from).w).toBe(0);
    expect(at(from + 1).w).toBeGreaterThan(0);
    expect(at(from + 1).w).toBeLessThan(1);
    expect(at(11).w).toBe(1);
  });
});
