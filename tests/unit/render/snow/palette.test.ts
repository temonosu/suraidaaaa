import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { bandTone, hexToRgb, paletteAt, snowTone } from '../../../../src/render/snow/palette.ts';

const FUJI = [0xf4eae2, 0xecc8b8, 0xc0b7be, 0x7989a7, 0x3e5079];

const close = (a: readonly number[], b: readonly number[]): void => {
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i] as number, 6));
};

describe('雪の配色 palette', () => {
  it('[REQ-SNOW-07] 調整値のパレットは Fuji morning の5色', () => {
    expect(tuning.snow.palette).toEqual(FUJI);
  });

  it('[REQ-SNOW-07] 0%・25%・50%・75%・100% の位置でパレットの色そのものになる', () => {
    FUJI.forEach((hex, i) => close(paletteAt(i / 4, FUJI), hexToRgb(hex)));
  });

  it('[REQ-SNOW-07] 色の間は sRGB の値のまま直線で補間し、範囲の外は端の色にする', () => {
    const a = hexToRgb(FUJI[0] as number);
    const b = hexToRgb(FUJI[1] as number);
    close(paletteAt(0.125, FUJI), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    close(paletteAt(-1, FUJI), a);
    close(paletteAt(2, FUJI), hexToRgb(FUJI[4] as number));
  });

  it('[REQ-SNOW-07] パレットの位置が進むほど暗くなる', () => {
    const lum = (c: readonly number[]): number =>
      0.2126 * (c[0] as number) + 0.7152 * (c[1] as number) + 0.0722 * (c[2] as number);
    let prev = Infinity;
    for (let t = 0; t <= 1; t += 0.05) {
      const l = lum(paletteAt(t, FUJI));
      expect(l).toBeLessThanOrEqual(prev + 1e-9);
      prev = l;
    }
  });
});

describe('明るさの帯 bandTone', () => {
  it('[REQ-SNOW-07] 強さ 1 では、帯の中は段の値に平らになる', () => {
    const band = 0.055;
    expect(bandTone(0.06, band, 0.3, 1)).toBeCloseTo(band, 6);
    expect(bandTone(0.07, band, 0.3, 1)).toBeCloseTo(band, 6);
    expect(bandTone(0.12, band, 0.3, 1)).toBeCloseTo(2 * band, 6);
  });

  it('[REQ-SNOW-07] 段の境目（小数部 0.5）はなだらかにつながり、単調に増える', () => {
    const band = 0.055;
    expect(bandTone(1.5 * band, band, 0.3, 1)).toBeCloseTo(1.5 * band, 6);
    let prev = -Infinity;
    for (let t = 0; t <= 0.5; t += 0.001) {
      const v = bandTone(t, band, 0.3, 1);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = v;
    }
  });

  it('[REQ-SNOW-07] 強さで元の値と混ぜる。強さ 0 と帯の幅 0 では元の値のまま', () => {
    const t = 0.07;
    const full = bandTone(t, 0.055, 0.3, 1);
    expect(bandTone(t, 0.055, 0.3, 0.75)).toBeCloseTo(t + (full - t) * 0.75, 6);
    expect(bandTone(t, 0.055, 0.3, 0)).toBeCloseTo(t, 6);
    expect(bandTone(t, 0, 0.3, 1)).toBe(t);
  });
});

describe('パレット上の位置 snowTone', () => {
  const t = { shadeRange: 0.55, cavityTone: 0.3 };

  it('[REQ-SNOW-07] 平らで日の当たる面は基本の位置のまま', () => {
    expect(snowTone(0.1, 1, 0, t)).toBeCloseTo(0.1, 6);
  });

  it('[REQ-SNOW-07] 太陽に背くほど、凹みの奥ほど、紺の側に進む', () => {
    expect(snowTone(0.1, 0, 0, t)).toBeCloseTo(0.65, 6);
    expect(snowTone(0.1, 1, 1, t)).toBeCloseTo(0.4, 6);
    expect(snowTone(0.1, 0.5, 0, t)).toBeGreaterThan(snowTone(0.1, 1, 0, t));
  });

  it('[REQ-SNOW-07] 0..1 に収める', () => {
    expect(snowTone(0.9, 0, 1, t)).toBe(1);
    expect(snowTone(-0.5, 1, 0, t)).toBe(0);
  });
});
