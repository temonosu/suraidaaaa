import { describe, expect, it } from 'vitest';
import {
  crispContrast,
  halationMask,
  lensFringeFactor,
} from '../../../../src/render/fx/digicamLook.ts';

describe('平成デジカメ風の軽量滲み・色仕上げ', () => {
  it('[REQ-SNOW-13] ハレーションは暗部・中間調で 0 のまま、ハイライトだけ滑らかに滲む', () => {
    expect(halationMask(0)).toBe(0);
    expect(halationMask(0.5)).toBe(0);
    expect(halationMask(0.66)).toBe(0);
    expect(halationMask(0.85)).toBeGreaterThan(0);
    expect(halationMask(0.85)).toBeLessThan(1);
    expect(halationMask(1.05)).toBe(1);
  });

  it('[REQ-SNOW-13] レンズの色収差は画面中央で 0、四隅に向かって強まる', () => {
    expect(lensFringeFactor(0.5, 0.5)).toBe(0);
    expect(lensFringeFactor(0.55, 0.5)).toBe(0);
    expect(lensFringeFactor(0.95, 0.95)).toBeGreaterThan(lensFringeFactor(0.75, 0.5));
    expect(lensFringeFactor(0, 0)).toBeCloseTo(lensFringeFactor(1, 1), 6);
  });

  it('[REQ-SNOW-08] S字コントラストは黒浮き・白飛びさせず、シャドウを締めて単調に増える', () => {
    expect(crispContrast(0)).toBe(0);
    expect(crispContrast(1)).toBe(1);
    expect(crispContrast(0.5)).toBeCloseTo(0.5, 6);
    // シャドウは締まる（元より暗く）、ハイライトはクリアに（元より明るく）
    expect(crispContrast(0.2)).toBeLessThan(0.2);
    expect(crispContrast(0.8)).toBeGreaterThan(0.8);
    let prev = 0;
    for (let x = 0; x <= 1.0001; x += 0.05) {
      const y = crispContrast(x);
      expect(y).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = y;
    }
  });
});
