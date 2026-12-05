import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import {
  cavityAO,
  iceSheen,
  packedAmount,
  rimLight,
  snowHeight,
  wrapDiffuse,
} from '../../../../src/render/snow/snowShading.ts';

describe('もふもふのシェーディング', () => {
  it('[REQ-SNOW-07] ラップディフューズは光を裏側へ回り込ませる。wrap 0 は通常の拡散', () => {
    expect(wrapDiffuse(0.5, 0)).toBeCloseTo(0.5, 6);
    expect(wrapDiffuse(-0.3, 0)).toBe(0);
    expect(wrapDiffuse(0, 0.45)).toBeCloseTo(0.45 / 1.45, 6);
    expect(wrapDiffuse(-0.2, 0.45)).toBeGreaterThan(0);
    expect(wrapDiffuse(1, 0.45)).toBeCloseTo(1, 6);
    expect(wrapDiffuse(-1, 0.45)).toBe(0);
  });

  it('[REQ-SNOW-07] リム光は斜めから見るほど強く、押し固めた所（R）ほど弱い', () => {
    const p = tuning.snow.rimPower;
    const s = tuning.snow.rim;
    expect(rimLight(1, p, s, 0)).toBe(0);
    expect(rimLight(0.2, p, s, 0)).toBeGreaterThan(rimLight(0.6, p, s, 0));
    expect(rimLight(0.2, p, s, 0.5)).toBeCloseTo(rimLight(0.2, p, s, 0) * 0.5, 6);
    expect(rimLight(0.2, p, s, 1)).toBe(0);
  });

  it('[REQ-SNOW-07] 押し固めの色の割合は R × packedTint', () => {
    expect(packedAmount(0, 0.55)).toBe(0);
    expect(packedAmount(1, 0.55)).toBeCloseTo(0.55, 6);
    expect(packedAmount(2, 0.55)).toBeCloseTo(0.55, 6);
  });

  it('[REQ-SNOW-03] 高さ = − R × 雪の深さ ＋ G × 盛り上がりの高さ', () => {
    const t = { snowDepth: 0.1, rimHeight: 0.06 };
    expect(snowHeight(0, 0, t)).toBe(0);
    expect(snowHeight(1, 0, t)).toBeCloseTo(-0.1, 6);
    expect(snowHeight(0, 1, t)).toBeCloseTo(0.06, 6);
    expect(snowHeight(0.5, 0.5, t)).toBeCloseTo(-0.02, 6);
  });

  it('[REQ-SNOW-07] 日向の雪は真っ白ではない（アイボリー〜ペールブルー）、陰は青みがある', () => {
    const rgb = (hex: number): number[] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
    for (const hex of [tuning.snow.snowColor, tuning.snow.snowPale]) {
      expect(Math.min(...rgb(hex))).toBeLessThan(250);
    }
    for (const hex of [tuning.snow.shadowColor, tuning.snow.packedColor]) {
      const [r, , b] = rgb(hex);
      expect(b).toBeGreaterThan(r as number);
    }
  });

  it('[REQ-SNOW-07] 圧雪面の氷光沢は未踏で 0、押し固めた面でハーフベクトルに近いほど強い', () => {
    expect(iceSheen(1, 0)).toBe(0);
    expect(iceSheen(0, 1)).toBe(0);
    expect(iceSheen(0.95, 1)).toBeGreaterThan(iceSheen(0.6, 1));
    expect(iceSheen(0.95, 1)).toBeGreaterThan(iceSheen(0.95, 0.3));
  });

  it('[REQ-SNOW-07] 溝や路肩の簡易 AO は押し固め・路肩の影が増えるほど下がり、下限 aoMin を下回らない', () => {
    expect(cavityAO(0, 0, tuning.snow)).toBe(1);
    expect(cavityAO(1, 0, tuning.snow)).toBeCloseTo(1 - tuning.snow.aoPacked, 6);
    expect(cavityAO(0, 1, tuning.snow)).toBeCloseTo(1 - tuning.snow.aoEdge, 6);
    expect(cavityAO(1, 1, tuning.snow)).toBeGreaterThanOrEqual(tuning.snow.aoMin);
    expect(cavityAO(1, 1, { ...tuning.snow, aoPacked: 1, aoEdge: 1 })).toBe(tuning.snow.aoMin);
  });
});
