import { ACES_GLSL } from '../scene/look.ts';

/**
 * 平成のコンパクトデジカメ（CCD センサー＋小型レンズ）風の軽量 1 パス仕上げ。
 * 重いマルチパスブルームは使わず、ハイライト限定の 4 点ハレーション滲み・画面端の微細な色収差・
 * クリアで眠くならない S 字コントラスト＆記憶色発色・極微細なシャドウ粒状感を 1 パスで行う。
 * GLSL ES 1.00 準拠（ADR 0006）。
 */

const clamp01 = (x: number): number => Math.min(Math.max(x, 0), 1);

const smoothstep = (a: number, b: number, x: number): number => {
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};

/** ハイライト滲み（ハレーション）の重み（0..1）。暗部・中間調は 0 のままクッキリ保ち、明るい所だけ滲ませる */
export function halationMask(luma: number): number {
  return smoothstep(0.66, 1.02, luma);
}

/** レンズ端の色収差の強さ（0..1）。画面中央は 0、四隅に向かって緩やかに増える */
export function lensFringeFactor(u: number, v: number): number {
  const dx = (u - 0.5) * 2;
  const dy = (v - 0.5) * 2;
  const r = Math.hypot(dx, dy);
  return smoothstep(0.35, 1.35, r);
}

/**
 * 眠くならないクリアな S 字コントラスト（黒浮きさせず、シャドウを引き締めハイライトを澄ませる）。
 * 入力 0..1 → 出力 0..1、単調増加
 */
export function crispContrast(x: number, strength = 0.14): number {
  const c = clamp01(x);
  const s = c * c * (3 - 2 * c);
  return clamp01(c + (s - c) * strength);
}

/** 平成デジカメ仕上げの軽量 1 パス・フラグメントシェーダー */
export const digicamFragment = /* glsl */ `
uniform sampler2D tScene;   // sRGB ターゲット（読むと線形の色・トーンマッピング前）
${ACES_GLSL}
uniform vec2 uRes;          // 描画バッファの大きさ（px）
uniform float uPixelRatio;
uniform float uTime;
varying vec2 vUv;

vec3 toSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// 線形の色に ACES と sRGB 変換を掛ける（画面直描きと同じ基準）
vec3 sampleDisplay(vec2 uv) {
  vec3 lin = texture2D(tScene, clamp(uv, vec2(0.0), vec2(1.0))).rgb;
  return toSrgb(lookACES(lin));
}

// 明るい部分だけを抽出してハレーションの種にする
vec3 sampleHighlight(vec2 uv) {
  vec3 c = sampleDisplay(uv);
  float m = smoothstep(0.66, 1.02, luma(c));
  return c * m;
}

void main() {
  vec2 uv = vUv;
  vec2 dCenter = uv - vec2(0.5);
  float dist = length(dCenter * 2.0);
  float fringe = smoothstep(0.35, 1.35, dist);

  // 1. 画面端だけ極わずかにレンズ色収差（中央は 0px で文字・ソリが完全シャープ）
  vec2 chromaShift = dCenter * (0.0014 * fringe);
  vec3 base = sampleDisplay(uv);
  if (fringe > 0.001) {
    float rCh = sampleDisplay(uv + chromaShift).r;
    float bCh = sampleDisplay(uv - chromaShift).b;
    base = vec3(mix(base.r, rCh, 0.7), base.g, mix(base.b, bCh, 0.7));
  }

  // 2. 平成コンデジ（CCD）特有のハイライト滲み（ハレーション）：斜め 4 点の軽量 1 パスサンプリング
  vec2 texel = vec2(1.0) / max(uRes, vec2(1.0));
  vec2 off = texel * (3.2 * uPixelRatio);
  vec3 halo = (
    sampleHighlight(uv + vec2( off.x,  off.y)) +
    sampleHighlight(uv + vec2(-off.x,  off.y)) +
    sampleHighlight(uv + vec2( off.x, -off.y)) +
    sampleHighlight(uv + vec2(-off.x, -off.y))
  ) * 0.25;
  // 空や雪のハイライトが建物の輪郭へふわっと回り込む。少しだけ暖色寄りの光滲み
  vec3 col = base + halo * vec3(1.03, 1.0, 0.96) * 0.26;

  // 3. 眠くならないクリアなカラー仕上げ：S字コントラストで黒を締め、発色を少しだけ鮮明に
  vec3 sCurve = col * col * (3.0 - 2.0 * col);
  col = mix(col, sCurve, 0.14);
  float y = luma(col);
  // 彩度をわずかに引き上げ（+9%）、平成コンデジのハッキリした記憶色に寄せる
  col = mix(vec3(y), col, 1.09);

  // 4. CCD センサーの繊細なシャドウ粒状感（暗〜中間調にだけごく薄く）
  float shadowMask = 1.0 - smoothstep(0.15, 0.85, y);
  float grain = (hash12(floor(uv * uRes) + fract(uTime * 12.0) * 17.0) - 0.5) * 0.022 * shadowMask;
  col += vec3(grain);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
