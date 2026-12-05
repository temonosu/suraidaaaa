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
  applySnowCover,
  groundShade,
  hasSnowCover,
  snowAmount,
  snowCoverDecorator,
  SnowUniforms,
} from '../../../../src/render/snow/snowCover.ts';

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

  it('[REQ-SNOW-01] 足元に接地の陰（簡易 AO）を付け、上へ行くほど薄れ、高さ groundAoHeight で消える', () => {
    expect(groundShade(0, t)).toBeCloseTo(t.groundAo, 6);
    expect(groundShade(-0.3, t)).toBeCloseTo(t.groundAo, 6);
    expect(groundShade(t.groundAoHeight, t)).toBe(1);
    expect(groundShade(5, t)).toBe(1);
    let prev = 0;
    for (let y = 0; y <= t.groundAoHeight; y += 0.05) {
      const v = groundShade(y, t);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(t.groundAo).toBeGreaterThan(0.5);
    expect(t.groundAo).toBeLessThan(1);
  });

  it('[REQ-SNOW-01] 足元の陰と壁のムラは、調整値（uGroundAo）をシェーダーに渡して使う', () => {
    const snow = new SnowUniforms(t);
    const m = applySnowCover(new MeshStandardMaterial(), snow);
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader:
        '#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>',
    } as unknown as Parameters<NonNullable<typeof m.onBeforeCompile>>[0];
    m.onBeforeCompile(shader, undefined as never);
    const u = shader.uniforms as Record<string, { value: unknown }>;
    expect(u['uGroundAo']).toBe(snow.uGroundAo);
    expect(snow.uGroundAo.value.toArray()).toEqual([
      t.groundAo,
      t.groundAoHeight,
      t.wallGrime,
      t.dampEdge,
    ]);
    expect(shader.fragmentShader).toContain('uGroundAo');
    expect(shader.vertexShader).toContain('vSnowLocalY = transformed.y');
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
