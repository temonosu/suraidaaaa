import { describe, expect, it } from 'vitest';
import { computeRenderSize } from '../../../../src/render/scene/renderSize.ts';

describe('computeRenderSize', () => {
  it('[REQ-SETUP-09] ピクセル比は上限を超えない', () => {
    expect(computeRenderSize(390, 844, 3, 2).pixelRatio).toBe(2);
    expect(computeRenderSize(390, 844, 1.5, 2).pixelRatio).toBe(1.5);
  });

  it('[REQ-SETUP-09] 幅・高さ・アスペクト比を返す', () => {
    const s = computeRenderSize(390.7, 844.2, 2, 2);
    expect(s.width).toBe(390);
    expect(s.height).toBe(844);
    expect(s.aspect).toBeCloseTo(390 / 844);
  });

  it('[REQ-SETUP-09] 大きさが 0 でも 1 以上に丸め、不正なピクセル比は 1 とみなす', () => {
    const s = computeRenderSize(0, 0, Number.NaN, 2);
    expect(s.width).toBe(1);
    expect(s.height).toBe(1);
    expect(s.pixelRatio).toBe(1);
  });
});
