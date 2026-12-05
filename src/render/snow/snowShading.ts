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

/**
 * 圧雪面・ソリの跡の氷っぽい光沢（グレース・スペキュラ）。
 * nh = dot(N, H)。押し固められた雪（packed）ほど朝日の光を帯状に反射する
 */
export function iceSheen(nh: number, packed: number): number {
  const p = clamp01(packed);
  if (p <= 0) return 0;
  const h = clamp01(nh);
  // 広い艶（圧雪のしっとりした光沢）＋鋭い艶（氷面の反射）
  return p * (0.16 * Math.pow(h, 14) + 0.34 * Math.pow(h, 64));
}

/**
 * 住宅街の雪道にある左右2本の自然なタイヤ轍（わだち）の圧雪度（0..1）。
 * lateral は道の中心からの横位置（m）、meander は道に沿った緩やかな蛇行（m）
 */
export function roadRutAmount(lateral: number, meander = 0): number {
  const x = lateral - meander;
  const dL = (x + 1.15) / 0.42;
  const dR = (x - 1.15) / 0.42;
  return clamp01(Math.max(Math.exp(-(dL * dL)), Math.exp(-(dR * dR))));
}

/**
 * 溝・轍・路肩の窪みでの簡易アンビエントオクルージョン係数（0.65..1.0）。
 * 深く押し固められた溝の底や路肩の土手の根元を冷たく引き締める
 */
export function cavityAO(packed: number, edgeShadow: number): number {
  const k = 1 - 0.24 * clamp01(packed) - 0.14 * clamp01(edgeShadow);
  return Math.max(0.65, Math.min(1, k));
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
float snowIceSheen(float nh, float packed) {
  float p = clamp(packed, 0.0, 1.0);
  float h = clamp(nh, 0.0, 1.0);
  return p * (0.16 * pow(h, 14.0) + 0.34 * pow(h, 64.0));
}
float snowRoadRut(float lateral, float meander) {
  float x = lateral - meander;
  float dL = (x + 1.15) / 0.42;
  float dR = (x - 1.15) / 0.42;
  return clamp(max(exp(-dL * dL), exp(-dR * dR)), 0.0, 1.0);
}
float snowCavityAO(float packed, float edgeShadow) {
  return clamp(1.0 - 0.24 * clamp(packed, 0.0, 1.0) - 0.14 * clamp(edgeShadow, 0.0, 1.0), 0.65, 1.0);
}
`;
