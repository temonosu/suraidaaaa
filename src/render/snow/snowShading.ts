import type { SnowTuning } from '../../config/tuning.ts';

/**
 * もふもふのシェーディングの式（REQ-SNOW-07、REQ-SNOW-03。012 design「もふもふのシェーディング」「ソリの跡：動的圧雪」）。
 * three に依存しない純粋な関数と、同じ式の GLSL（GLSL ES 1.00 の範囲。ADR 0006）。
 */

const clamp01 = (x: number): number => Math.min(Math.max(x, 0), 1);

/** ラップディフューズ：光を裏側へ回り込ませる。wrap = 0 で通常の max(dot(N, L), 0) */
export function wrapDiffuse(nl: number, wrap: number): number {
  return clamp01((nl + wrap) / (1 + wrap));
}

/** フレネルのリム光。nv = dot(N, V)。押し固めた所（packed = R）ほど弱い */
export function rimLight(nv: number, power: number, strength: number, packed: number): number {
  return strength * Math.pow(1 - clamp01(nv), power) * (1 - clamp01(packed));
}

/** 押し固めた所の色を、押し固めの色に寄せる割合 */
export function packedAmount(r: number, tint: number): number {
  return clamp01(r) * clamp01(tint);
}

/** 動的圧雪の高さ（m）：− R × 雪の深さ ＋ G × 盛り上がりの高さ */
export function snowHeight(
  r: number,
  g: number,
  t: Pick<SnowTuning, 'snowDepth' | 'rimHeight'>,
): number {
  return -clamp01(r) * t.snowDepth + clamp01(g) * t.rimHeight;
}

/** 上の関数と同じ式の GLSL */
export const SHADING_GLSL = /* glsl */ `
float snowWrapDiffuse(float nl, float wrap) {
  return clamp((nl + wrap) / (1.0 + wrap), 0.0, 1.0);
}
float snowRimLight(float nv, float power, float strength, float packed) {
  return strength * pow(1.0 - clamp(nv, 0.0, 1.0), power) * (1.0 - clamp(packed, 0.0, 1.0));
}
float snowPackedAmount(float r, float tint) {
  return clamp(r, 0.0, 1.0) * clamp(tint, 0.0, 1.0);
}
`;
