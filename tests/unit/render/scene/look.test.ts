import { ACESFilmicToneMapping, NoToneMapping, SRGBColorSpace } from 'three';
import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { applyLook, type LookTarget, sunDirection } from '../../../../src/render/scene/look.ts';

describe('色と光', () => {
  it('[REQ-SNOW-08] ACES Filmic のトーンマッピングと露出、sRGB の出力を設定する', () => {
    const r: LookTarget = {
      toneMapping: NoToneMapping,
      toneMappingExposure: 1,
      outputColorSpace: 'srgb-linear',
    };
    applyLook(r, tuning.light);
    expect(r.toneMapping).toBe(ACESFilmicToneMapping);
    expect(r.toneMappingExposure).toBe(tuning.light.exposure);
    expect(r.outputColorSpace).toBe(SRGBColorSpace);
  });

  it('[REQ-SNOW-08] 露出の初期値は抑えめ（0.85〜0.90）', () => {
    expect(tuning.light.exposure).toBeGreaterThanOrEqual(0.85);
    expect(tuning.light.exposure).toBeLessThanOrEqual(0.9);
  });

  it('[REQ-SNOW-08] 太陽は低い高度（斜光）から当たる', () => {
    const d = sunDirection(tuning.light.sunElevation, tuning.light.sunAzimuth);
    expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 6);
    const elevation = (Math.asin(d.y) * 180) / Math.PI;
    expect(elevation).toBeGreaterThan(5);
    expect(elevation).toBeLessThan(35);
  });

  it('[REQ-SNOW-08] 方位は −z から +x の向きへ測る', () => {
    const front = sunDirection(0, 0);
    expect(front.z).toBeCloseTo(-1, 6);
    const right = sunDirection(0, 90);
    expect(right.x).toBeCloseTo(1, 6);
    expect(sunDirection(90, 0).y).toBeCloseTo(1, 6);
  });
});
