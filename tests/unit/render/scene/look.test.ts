import { CustomToneMapping, NoToneMapping, SRGBColorSpace, ShaderChunk } from 'three';
import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import {
  applyLook,
  gradeColor,
  gradeUniform,
  installGrade,
  type LookTarget,
  sunDirection,
} from '../../../../src/render/scene/look.ts';

describe('色と光', () => {
  it('[REQ-SNOW-08] ACES Filmic のあとに色の仕上げを掛けるトーンマッピングと露出、sRGB の出力を設定する', () => {
    const r: LookTarget = {
      toneMapping: NoToneMapping,
      toneMappingExposure: 1,
      outputColorSpace: 'srgb-linear',
    };
    applyLook(r, tuning.light);
    expect(r.toneMapping).toBe(CustomToneMapping);
    // three の CustomToneMapping を「ACES → 色の仕上げ」に差し替える（後処理のパスは足さない）
    expect(ShaderChunk.tonemapping_pars_fragment).toContain(
      'return lookGrade( ACESFilmicToneMapping( color ), vec4( 0.1400, 1.0900, 0.2600, 0.6600 ) )',
    );
    // 後処理のフレームにも同じ値を渡す
    expect(gradeUniform.value.toArray()).toEqual([
      tuning.light.gradeContrast,
      tuning.light.gradeSaturation,
      tuning.light.gradeGlow,
      tuning.light.gradeGlowStart,
    ]);
    expect(installGrade(tuning.light)).toBe(true);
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

  it('[REQ-SNOW-08] 色の仕上げは黒を浮かせず白を飛ばさず、黒を締め、明るい所を暖かく持ち上げ、彩度を少し上げる', () => {
    const g = tuning.light;
    const k = (v: number): [number, number, number] => [v, v, v];
    expect(gradeColor(k(0), g)[1]).toBe(0);
    expect(gradeColor(k(1), g)[1]).toBeCloseTo(1, 6);
    // 暗い所は締まる、明るい所は持ち上がる（表示の明るさで比べる）
    const shown = (c: readonly number[]): number => Math.sqrt(c[1] ?? 0);
    expect(shown(gradeColor(k(0.02), g))).toBeLessThan(shown(k(0.02)));
    expect(shown(gradeColor(k(0.6), g))).toBeGreaterThan(shown(k(0.6)));
    // 明るい所の肩は暖かい（赤 > 青）
    const hi = gradeColor(k(0.7), g);
    expect(hi[0]).toBeGreaterThan(hi[2]);
    // 彩度が上がる
    const c: [number, number, number] = [0.3, 0.2, 0.1];
    const o = gradeColor(c, { ...g, gradeGlow: 0, gradeContrast: 0 });
    expect(o[0] - o[2]).toBeGreaterThan(c[0] - c[2]);
    // 単調（灰色の明るさの順は変わらない）
    let prev = -1;
    for (let v = 0; v <= 1.0001; v += 0.02) {
      const y = gradeColor(k(v), g)[1];
      expect(y).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = y;
    }
  });
});
