import { describe, expect, it } from 'vitest';
import { DUST_BOX, wrapInBox } from '../../../../src/render/fx/DiamondDust.ts';
import { sunFacing } from '../../../../src/render/fx/LightLeak.ts';
import { MAX_SHADOW_LENGTH, sunShadow } from '../../../../src/render/game/sunShadow.ts';
import { sunDirection } from '../../../../src/render/scene/look.ts';
import {
  MOUNTAIN_LAYERS,
  MOUNTAIN_POINTS,
  buildMountainRing,
} from '../../../../src/render/scene/sky.ts';

describe('晴れた雪山の朝', () => {
  it('[REQ-SNOW-10] 遠くの雪山は決まった形で、2列がぐるりと閉じ、高さが範囲内', () => {
    const a = buildMountainRing(7);
    const b = buildMountainRing(7);
    expect(Array.from(a.position)).toEqual(Array.from(b.position));
    expect(Array.from(buildMountainRing(8).position)).not.toEqual(Array.from(a.position));
    expect(a.ridges).toHaveLength(MOUNTAIN_LAYERS.length);
    a.ridges.forEach((ridge, l) => {
      const layer = MOUNTAIN_LAYERS[l];
      expect(ridge).toHaveLength(MOUNTAIN_POINTS + 1);
      expect(ridge[0]).toBeCloseTo(ridge[MOUNTAIN_POINTS] as number, 9);
      for (const h of ridge) {
        expect(h).toBeGreaterThanOrEqual((layer?.minHeight ?? 0) - 1e-9);
        expect(h).toBeLessThanOrEqual((layer?.maxHeight ?? 0) + 1e-9);
      }
      // 山と谷がある（平らな帯ではない）
      expect(Math.max(...ridge) - Math.min(...ridge)).toBeGreaterThan(4);
    });
    // 奥の列（0）を先に並べ、面はカメラ（原点）の側を向く
    const n = a.layer.length;
    expect(a.layer[0]).toBe(0);
    expect(a.layer[n - 1]).toBe(1);
    for (let i = 1; i < n; i++) expect(a.layer[i]).toBeGreaterThanOrEqual(a.layer[i - 1] as number);
    for (let v = 0; v < n; v += 3) {
      const dot =
        (a.normal[v * 3] as number) * (a.position[v * 3] as number) +
        (a.normal[v * 3 + 2] as number) * (a.position[v * 3 + 2] as number) +
        (a.normal[v * 3 + 1] as number) * (a.position[v * 3 + 1] as number);
      expect(dot).toBeLessThanOrEqual(1e-6);
    }
    expect(a.height.every((h) => h >= 0 && h <= 1)).toBe(true);
  });

  it('[REQ-SNOW-11] ソリの影は太陽と逆向きに伸び、太陽が低いほど長い（上限あり）', () => {
    const sun = sunDirection(22, 60);
    const s = sunShadow(22, 60, 0.9);
    expect(Math.hypot(s.dx, s.dz)).toBeCloseTo(1, 9);
    expect(s.dx * sun.x + s.dz * sun.z).toBeLessThan(0);
    expect(s.length).toBeCloseTo(0.9 / Math.tan((22 * Math.PI) / 180), 6);
    expect(sunShadow(10, 60, 0.9).length).toBeGreaterThan(s.length);
    expect(sunShadow(40, 60, 0.9).length).toBeLessThan(s.length);
    expect(sunShadow(1, 60, 0.9).length).toBe(MAX_SHADOW_LENGTH);
    expect(sunShadow(90, 60, 0.9).length).toBeCloseTo(0, 6);
  });

  it('[REQ-SNOW-12] 細氷の粒は、どこにあっても箱の中へ折り返し、箱の中はそのまま', () => {
    const c: [number, number, number] = [100, 5, -300];
    for (const p of [
      [0, 0, 0],
      [1000, -50, 9999],
      [-12345.6, 7, 0.5],
    ] as [number, number, number][]) {
      const w = wrapInBox(p, c, DUST_BOX);
      for (let i = 0; i < 3; i++) {
        expect(Math.abs((w[i] as number) - c[i]!)).toBeLessThanOrEqual(DUST_BOX[i]! / 2 + 1e-9);
        // 箱の大きさの整数倍だけ動かす
        const k = ((w[i] as number) - p[i]!) / DUST_BOX[i]!;
        expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-6);
      }
    }
    const inside: [number, number, number] = [103, 6, -290];
    expect(wrapInBox(inside, c, DUST_BOX)).toEqual(inside);
  });

  it('[REQ-SNOW-13] 光のにじみは、太陽が真横より後ろで 0、前ほど強い', () => {
    expect(sunFacing(-1)).toBe(0);
    expect(sunFacing(0)).toBe(0);
    expect(sunFacing(1)).toBe(1);
    const xs = [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.8];
    for (let i = 1; i < xs.length; i++)
      expect(sunFacing(xs[i]!)).toBeGreaterThanOrEqual(sunFacing(xs[i - 1]!));
  });
});
