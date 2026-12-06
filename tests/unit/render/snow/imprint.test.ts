import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { rasterizeImprint, sampleImprint } from '../../../../src/render/snow/imprint.ts';
import { SnowField } from '../../../../src/render/snow/snowField.ts';

const OPT = { cell: 0.02, rimRadius: 0.1, rimWidth: 0.07, fullRimDepth: 0.09, blur: 0 };

/** x0..x1、z0..z1 の水平な四角（高さ y）の三角形 2 枚 */
function quad(x0: number, x1: number, z0: number, z1: number, y: number): number[] {
  return [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1];
}

const sample = (imp: NonNullable<ReturnType<typeof rasterizeImprint>>, x: number, z: number) => {
  const out = { depth: 0, rim: 0 };
  sampleImprint(imp, x, z, out);
  return out;
};

describe('雪に埋もれた所の跡（007 REQ-FLOW-01）', () => {
  it('[REQ-FLOW-01] 雪の面より下に出た形を上から塗り、深さは雪の面からの距離。周りが盛り上がる', () => {
    // 雪の面 0 より 0.05m 下の 0.4m × 0.2m の底と、雪の面より上の天板
    const tris = new Float32Array([
      ...quad(-0.2, 0.2, -0.1, 0.1, -0.05),
      ...quad(-0.2, 0.2, -0.1, 0.1, 0.3),
    ]);
    const imp = rasterizeImprint(tris, 0, OPT);
    expect(imp).not.toBeNull();
    if (!imp) return;
    expect(sample(imp, 0, 0).depth).toBeCloseTo(0.05, 4);
    expect(sample(imp, 0.15, 0.05).depth).toBeCloseTo(0.05, 4);
    // 形の外は沈まず、縁から rimRadius ほど外が盛り上がる
    const out = sample(imp, 0.2 + OPT.rimRadius, 0);
    expect(out.depth).toBe(0);
    expect(out.rim).toBeGreaterThan(0.4);
    expect(sample(imp, 0, 0).rim).toBe(0);
    expect(sample(imp, 0.2 + 0.6, 0).rim).toBe(0);
    // 雪の面より上にしかなければ跡はない
    expect(rasterizeImprint(new Float32Array(quad(-0.2, 0.2, -0.1, 0.1, 0.01)), 0, OPT)).toBeNull();
  });

  it('[REQ-FLOW-01] 浅く沈む所の盛り上がりは弱く、ぼかすと深さはなだらかになる', () => {
    const deep = rasterizeImprint(new Float32Array(quad(-0.2, 0.2, -0.2, 0.2, -0.09)), 0, OPT);
    const shallow = rasterizeImprint(new Float32Array(quad(-0.2, 0.2, -0.2, 0.2, -0.03)), 0, OPT);
    if (!deep || !shallow) throw new Error('跡がない');
    const x = 0.2 + OPT.rimRadius;
    expect(sample(shallow, x, 0).rim).toBeCloseTo(sample(deep, x, 0).rim / 3, 2);
    const soft = rasterizeImprint(new Float32Array(quad(-0.2, 0.2, -0.2, 0.2, -0.09)), 0, {
      ...OPT,
      blur: 0.06,
    });
    if (!soft) throw new Error('跡がない');
    expect(sample(soft, 0, 0).depth).toBeCloseTo(0.09, 3);
    // 縁のすぐ外にも少し沈み、縁のすぐ内は浅くなる
    expect(sample(soft, 0.22, 0).depth).toBeGreaterThan(0.005);
    expect(sample(soft, 0.18, 0).depth).toBeLessThan(0.09);
  });

  it('[REQ-FLOW-01] 動的圧雪に、置いた所・向きに合わせて R（深さ ÷ 雪の深さ）と G を描き込む', () => {
    const t = { ...tuning.snow, recover: 0 };
    const f = new SnowField(tuning.sled.roadHalfWidth, t);
    f.update(1 / 60, 0, 0, false);
    // 物の空間の x 方向に長い（1.0m × 0.1m）底。yaw = π/2 で道に沿う向きになる
    const imp = rasterizeImprint(new Float32Array(quad(-0.5, 0.5, -0.05, 0.05, -0.09)), 0, OPT);
    if (!imp) throw new Error('跡がない');
    const gen = f.generation;
    f.pressImprint(imp, 6, 1, Math.PI / 2, t.snowDepth, t.rimStrength);
    expect(f.depthAt(1, 6)).toBeCloseTo(0.09 / t.snowDepth, 1);
    // 道に沿って ±0.4m は沈み、横に 0.4m は沈まない
    expect(f.depthAt(1, 6.4)).toBeGreaterThan(0.3);
    expect(f.depthAt(1, 5.6)).toBeGreaterThan(0.3);
    expect(f.depthAt(1.4, 6)).toBe(0);
    // 横の縁の外が盛り上がる
    expect(f.rimAt(1 + 0.05 + OPT.rimRadius, 6)).toBeGreaterThan(0.2);
    // 前方の行を確保しても全部は消さない。消すと generation が増える
    expect(f.generation).toBe(gen);
    f.clear();
    expect(f.generation).toBe(gen + 1);
    expect(f.depthAt(1, 6)).toBe(0);
  });
});
