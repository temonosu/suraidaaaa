/**
 * 画面効果のシェーダー（REQ-FEEL-11, 12。006 design「シェーダー」）。
 * データモッシュ、ピクセルソート、リソグラフを1パスで掛け、光の閃きは画面へ写すときに足す。
 * 強さが 0 の効果は uniform の分岐で飛ばす。
 */

import { ACES_GLSL } from '../scene/look.ts';

export const fullscreenVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * 履歴のターゲットを画面へ写し、光の閃き（REQ-FEEL-11）を足す。
 * 光は履歴に入れない（データモッシュで前のフレームを読むたびに明るさが積み重なるため）。
 */
export const compositeFragment = /* glsl */ `
uniform sampler2D tMap;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uCenter;
uniform float uFlash;
uniform float uSide;
uniform float uFlashStrength;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 uv = vUv;
  vec3 col = texture2D(tMap, uv).rgb;
  if (uFlash > 0.0) {
    vec3 cyan = vec3(0.35, 0.95, 1.0);
    float edge = uSide > 0.0 ? uv.x : 1.0 - uv.x;
    float glow = pow(edge, 7.0);
    vec2 d = (uv - uCenter) * vec2(uRes.x / uRes.y, 1.0);
    float r = length(d);
    float a = atan(d.y, d.x);
    float ray = floor(a * 48.0);
    float lane = step(0.82, hash(vec2(ray, 1.0)));
    float flow = fract(r * 3.0 - uTime * 4.0 - hash(vec2(ray, 2.0)));
    float streak = lane * smoothstep(0.75, 1.0, flow) * smoothstep(0.08, 0.35, r);
    float sideMask = smoothstep(0.0, 0.12, d.x * uSide);
    float amount = uFlash * uFlashStrength;
    col += cyan * (glow * 0.9 + streak * sideMask * 0.8) * amount;
    col += amount * amount * 0.06;
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export const screenFxFragment = /* glsl */ `
uniform sampler2D tScene;   // sRGB のターゲット。読むと線形の色（トーンマッピング前）
${ACES_GLSL}
uniform sampler2D tPrev;    // 前のフレームの出力（sRGB の値のまま）
uniform vec2 uRes;          // 描画バッファの大きさ（px）
uniform float uPixelRatio;
uniform float uTime;
uniform vec2 uCenter;       // 消失点（uv）
uniform float uFresh;       // 1 なら履歴を使わない
uniform float uMosh;
uniform float uRiso;
uniform float uSort;
uniform float uMoshBlock;
uniform float uMoshFlow;
uniform float uRisoDot;
uniform float uRisoShift;
uniform float uSortLength;
uniform float uSortThreshold;
uniform float uCenterStrength;
uniform float uEdgeInner;
uniform float uEdgeOuter;
varying vec2 vUv;

// 端ほど 1、中央ほど uCenterStrength（screenFxState.ts の edgeMask と同じ式）
float edgeMask(vec2 uv) {
  float d = length((uv - 0.5) * 2.0);
  return uCenterStrength + (1.0 - uCenterStrength) * smoothstep(uEdgeInner, uEdgeOuter, d);
}

vec3 toSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

// three は描画ターゲットにトーンマッピングを掛けないので、ここで同じ ACES と色の仕上げを掛ける（012 REQ-SNOW-08）
vec3 sceneAt(vec2 uv) {
  return toSrgb(lookTone(texture2D(tScene, clamp(uv, vec2(0.0), vec2(1.0))).rgb));
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

// 角度 a の格子で、濃さ d の網点（1 ならインクが乗る）
float halftone(vec2 px, float a, float cell, float d) {
  float s = sin(a);
  float c = cos(a);
  vec2 p = mat2(c, -s, s, c) * px;
  vec2 q = fract(p / cell) - 0.5;
  float r = sqrt(clamp(d, 0.0, 1.0)) * 0.62;
  float dist = length(q);
  float aa = 1.2 / cell;
  return 1.0 - smoothstep(r - aa, r + aa, dist);
}

vec2 inkDensity(vec3 c) {
  // x: ピンク、y: 青。明るい雪景色でもインクが乗るよう、コントラストを上げる
  float pink = 1.0 - (c.g * 0.65 + c.b * 0.35);
  float blue = 1.0 - (c.r * 0.7 + c.g * 0.3);
  return smoothstep(vec2(0.02), vec2(0.6), vec2(pink, blue));
}

// 帯ごとに、明るい色か暗い色を右へ引きずる（明るい雪景色では暗い家や電柱の筋が目立つ）
vec3 sortedAt(vec2 uv, vec3 base) {
  float band = floor(uv.y * uRes.y / ((2.0 + 4.0 * hash(vec2(floor(uv.y * 40.0), 5.0))) * uPixelRatio));
  float rh = hash(vec2(band, floor(uTime * 9.0)));
  if (rh < 0.3) return base;
  bool bright = rh > 0.8;
  float len = uSort * uSortLength * (0.3 + rh);
  vec3 best = base;
  float bestL = luma(base);
  for (int i = 1; i <= 12; i++) {
    vec3 c = sceneAt(uv - vec2(len * float(i) / 12.0, 0.0));
    float l = luma(c);
    if (bright ? (l > uSortThreshold && l > bestL) : (l < bestL)) {
      best = c;
      bestL = l;
    }
  }
  return best;
}

void main() {
  vec2 uv = vUv;
  vec3 col = sceneAt(uv);
  float tick = floor(uTime * 15.0);

  // 1. データモッシュ（REQ-FEEL-11）
  if (uMosh > 0.0) {
    float block = uMoshBlock * uPixelRatio;
    vec2 bp = floor(uv * uRes / block);
    float h = hash(bp + tick);
    vec2 center = (bp + 0.5) * block / uRes;
    // ブロックの中心で端からの倍率を決める（ブロックの中で途切れないように）
    float mosh = uMosh * edgeMask(center);
    float keep = step(1.0 - mosh * 0.7, hash(bp * 1.7 + tick + 3.1)) * (1.0 - uFresh);
    vec2 mv = (center - uCenter) * (0.3 + h) * uMoshFlow * mosh;
    vec3 prev = texture2D(tPrev, clamp(uv - mv, vec2(0.0), vec2(1.0))).rgb;
    vec3 shifted = vec3(
      texture2D(tPrev, clamp(uv - mv * 1.25, vec2(0.0), vec2(1.0))).r,
      prev.g,
      texture2D(tPrev, clamp(uv - mv * 0.75, vec2(0.0), vec2(1.0))).b
    );
    col = mix(col, shifted, keep);
  }

  // 3. ピクセルソート（REQ-FEEL-12）
  if (uSort > 0.0) {
    col = mix(col, sortedAt(uv, col), step(0.01, uSort) * edgeMask(uv));
  }

  // 4. リソグラフ（REQ-FEEL-12）
  if (uRiso > 0.0) {
    vec2 px = uv * uRes;
    float shift = uRisoShift * uPixelRatio * (0.7 + 0.6 * hash(vec2(tick, 7.0)));
    vec2 offP = vec2(shift, -shift * 0.6) / uRes;
    vec2 offB = -offP;
    float dPink = inkDensity(mix(sceneAt(uv + offP), col, 0.5)).x;
    float dBlue = inkDensity(mix(sceneAt(uv + offB), col, 0.5)).y;
    float cell = uRisoDot * uPixelRatio;
    // 紙の白を少し残しつつ、明るいところにも薄くピンクを乗せる
    float pinkDot = halftone(px + offP * uRes, 0.26, cell, 0.08 + dPink * 1.1);
    float blueDot = halftone(px + offB * uRes, 1.31, cell, dBlue * 1.15);
    vec3 paper = vec3(0.97, 0.95, 0.89);
    vec3 pinkInk = vec3(1.0, 0.282, 0.69);
    vec3 blueInk = vec3(0.0, 0.47, 0.75);
    vec3 riso = paper * mix(vec3(1.0), pinkInk, pinkDot * 0.95) * mix(vec3(1.0), blueInk, blueDot * 0.95);
    riso += (hash(px + tick) - 0.5) * 0.08;
    col = mix(col, riso, uRiso * edgeMask(uv));
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
