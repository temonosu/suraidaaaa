import type { IUniform, Material, WebGLProgramParametersWithUniforms } from 'three';
import { SHADING_GLSL } from './snowShading.ts';
import { NOISE_GLSL, type SnowUniforms, WORLD_POS_PARS, WORLD_POS_VERTEX } from './snowCover.ts';

/** road：遠くの道路（圧雪）、field：道の外（新雪）、near：近くの路面（形も動かす。REQ-SNOW-06） */
export type SnowSurfaceKind = 'road' | 'field' | 'near';

/** 道の分岐で、近くの路面がソリのいる側の道に合わせて横にずれる量（m。011 REQ-COURSE-12） */
const FORK_GLSL = /* glsl */ `
uniform vec4 uFork;       // (from, to, approach, 広がりの最大)。広がりの最大が 0 なら分岐なし
uniform float uNearSide;  // ソリのいる側（-1 / 1）
uniform float uNearHalf;  // 近くの路面が覆う横の範囲（中心から ±m）
float forkSmooth(float u) {
  u = clamp(u, 0.0, 1.0);
  return u * u * (3.0 - 2.0 * u);
}
float nearShift(float s) {
  if (uFork.w <= 0.0) return 0.0;
  return uNearSide * uFork.w
    * (forkSmooth((s - uFork.x) / uFork.z) - forkSmooth((s - (uFork.y - uFork.z)) / uFork.z));
}
`;

/** 頂点とフラグメントの両方で使う、雪の高さ（m）。tr は道に沿った座標（横位置 m、距離 m） */
const HEIGHT_GLSL = /* glsl */ `
uniform float uLumpHeight;

// -0.75..0.75
float snowLump(vec2 tr) {
  #ifdef SNOW_ROAD
    // 段ごとに向きを回して、ノイズの格子の向きをそろえない
    vec2 p1 = mat2(0.8, -0.6, 0.6, 0.8) * tr * vec2(2.6, 1.9);
    vec2 p2 = mat2(0.6, 0.8, -0.8, 0.6) * tr * vec2(5.7, 4.9);
    return snowNoise(p1) + 0.5 * snowNoise(p2 + 13.7) - 0.75;
  #else
    // 道の外：長い波長の吹きだまり
    vec2 p1 = mat2(0.8, -0.6, 0.6, 0.8) * tr * vec2(0.45, 0.3);
    vec2 p2 = mat2(0.6, 0.8, -0.8, 0.6) * tr * vec2(1.6, 1.3);
    return 1.5 * (snowNoise(p1) + 0.5 * snowNoise(p2 + 5.3) - 0.75);
  #endif
}

#ifdef SNOW_NEAR
uniform sampler2D uSnowField;  // 動的圧雪（REQ-SNOW-03）。R = 沈み込み、G = 盛り上がり。縦は繰り返し
uniform vec4 uFieldInfo;       // (道幅の半分, 輪の長さ m, 横の1マス m, 縦の1マス m)
uniform vec2 uFieldWindow;     // 値を描いてよい、道に沿った距離の範囲
uniform vec2 uSledPos;         // (道に沿った距離, 横位置)
uniform float uSnowDepth;
uniform float uRimHeight;

// 動的圧雪の (R, G)。範囲の外は 0、古い端は薄くする
vec2 snowFieldAt(vec2 tr) {
  if (tr.y < uFieldWindow.x || tr.y > uFieldWindow.y) return vec2(0.0);
  float fade = smoothstep(uFieldWindow.x, uFieldWindow.x + 1.0, tr.y);
  // 動的圧雪は、近くの路面の中心からの横位置で持つ（道の分岐でずれる。011 REQ-COURSE-12）
  vec2 uv = vec2((tr.x - nearShift(tr.y) + uFieldInfo.x) / (2.0 * uFieldInfo.x), tr.y / uFieldInfo.y);
  return texture2D(uSnowField, uv).rg * fade;
}
// 動的圧雪の高さ（m）：− R × 雪の深さ ＋ G × 盛り上がりの高さ
float snowFieldHeight(vec2 rg) {
  return -rg.x * uSnowDepth + rg.y * uRimHeight;
}
// ソリの真下で 0（平らにならす）、離れると 1
float snowFlatten(vec2 tr) {
  vec2 d = vec2((tr.x - uSledPos.y) / 1.0, (tr.y - uSledPos.x) / 1.6);
  return 1.0 - exp(-dot(d, d) * 2.0);
}
#endif

// でこぼこ（手続きの緩やかな起伏）。packed は押し固め（R）。押し固めた所は滑らか
float snowProcHeight(vec2 tr, float lumpK, float packed) {
  float h = lumpK * snowLump(tr);
  #ifdef SNOW_NEAR
    h *= snowFlatten(tr) * (1.0 - packed);
  #endif
  return h;
}
`;

function defines(kind: SnowSurfaceKind): string {
  if (kind === 'near') return '#define SNOW_ROAD\n#define SNOW_NEAR';
  return kind === 'road' ? '#define SNOW_ROAD' : '';
}

/** 近くの路面の頂点：行ごとの中心・向き・勾配をテクスチャから読み、雪の高さだけ上下に動かす */
const NEAR_VERTEX_PARS = /* glsl */ `
attribute vec2 nearCell;           // (横位置 m, 行の番号)
uniform highp sampler2D uNearRows; // 行 r の (x, y, z, 向き) と、2段目に (勾配, 横の傾き)（最近傍）
uniform float uNearRowCount;
uniform float uNearFrom;
uniform float uNearTo;
uniform float uNearStep;
uniform float uNearFade;
uniform float uRoadHalf;
varying vec3 vNearRight;
varying vec3 vNearFwd;
`;

const NEAR_NORMAL = /* glsl */ `
// 行の中心の uv で読む（GLSL ES 1.00。texelFetch を使わない）
float nearU = (floor(nearCell.y + 0.5) + 0.5) / uNearRowCount;
vec4 nearRow = texture2D(uNearRows, vec2(nearU, 0.25));
vec2 nearSlope = texture2D(uNearRows, vec2(nearU, 0.75)).xy;
float nearGrade = nearSlope.x;
float nearTilt = nearSlope.y; // 道路の雪の横の傾き（REQ-SNOW-09）
float nearC = cos(nearRow.w);
float nearS = sin(nearRow.w);
// 平らなときの、横と前の向き（ワールド）。陰影の向きはこれで決める（凹ませた三角形からは求めない）
vNearRight = normalize(vec3(nearC, nearTilt, nearS));
vNearFwd = normalize(vec3(nearS, nearGrade, -nearC));
vec3 objectNormal = normalize(cross(vNearRight, vNearFwd));
`;

const NEAR_POSITION = /* glsl */ `
float nearS0 = uNearFrom + nearCell.y * uNearStep;
// 道の分岐では、ソリのいる側の道に合わせて横にずらす（011 REQ-COURSE-12）
vec2 nearTr = vec2(nearCell.x + nearShift(nearS0), nearS0);
vec3 transformed = vec3(nearRow.x + nearTr.x * nearC, nearRow.y + nearTr.x * nearTilt, nearRow.z + nearTr.x * nearS);
// 範囲の端（後ろ、前、道の端）では平らに戻し、遠くの道路と土手につなぐ
float nearK = (1.0 - smoothstep(uRoadHalf - 0.45, uRoadHalf, abs(nearCell.x)))
  * smoothstep(uNearFrom, uNearFrom + 0.6, nearTr.y)
  * (1.0 - smoothstep(uNearTo - uNearFade, uNearTo, nearTr.y));
vec2 nearField = snowFieldAt(nearTr);
float nearH = snowProcHeight(nearTr, uLumpHeight, nearField.x) + snowFieldHeight(nearField);
transformed.y += nearH * nearK;
vSnowTrack = nearTr;
vSnowWorld = transformed; // メッシュはワールド座標のまま置く
vSnowLocalY = transformed.y;
`;

/**
 * 雪の地面の質感（REQ-SNOW-02、06。012 design「路面の質感」「近くの路面の形」）。
 * road と field はジオメトリの `track` 属性（横位置 m、道に沿った距離 m）を使う。
 * near は NearSnow のジオメトリと、extra の uniform（行のテクスチャ、ソリの溝の表）を使う。
 * 光の計算は、もふもふのシェーディング（REQ-SNOW-07。012 design「もふもふのシェーディング」）に置き換える。
 * GLSL ES 1.00 の範囲で書く（ADR 0006）。MeshLambertMaterial に使う。
 */
export function applySnowSurface(
  material: Material,
  kind: SnowSurfaceKind,
  u: SnowUniforms,
  extra: Record<string, IUniform> = {},
): Material {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, {
      uSnowColor: u.uSnowColor,
      uSnowPale: u.uSnowPale,
      uShadowColor: u.uShadowColor,
      uPackedColor: u.uPackedColor,
      uRimColor: u.uRimColor,
      uRoadPale: u.uRoadPale,
      uFieldPale: u.uFieldPale,
      uRoadMottle: u.uRoadMottle,
      uWrap: u.uWrap,
      uRim: u.uRim,
      uRimPower: u.uRimPower,
      uPackedTint: u.uPackedTint,
      uGrain: u.uGrain,
      uGrainRange: u.uGrainRange,
      uSparkle: u.uSparkle,
      uSparkleRange: u.uSparkleRange,
      uLumpHeight: u.uLumpHeight,
      uBumpRange: u.uBumpRange,
      uSnowDepth: u.uSnowDepth,
      uRimHeight: u.uRimHeight,
      uNearFrom: u.uNearFrom,
      uNearTo: u.uNearTo,
      uNearHalf: u.uNearHalf,
      uFork: u.uFork,
      uNearSide: u.uNearSide,
      ...extra,
    });
    const common = `${defines(kind)}
${WORLD_POS_PARS}
varying vec2 vSnowTrack;
${NOISE_GLSL}
${FORK_GLSL}
${HEIGHT_GLSL}`;
    let vertex = shader.vertexShader;
    if (kind === 'near') {
      vertex = vertex
        .replace('#include <common>', `#include <common>\n${common}\n${NEAR_VERTEX_PARS}`)
        .replace('#include <beginnormal_vertex>', NEAR_NORMAL)
        .replace('#include <begin_vertex>', NEAR_POSITION);
    } else {
      vertex = vertex
        .replace('#include <common>', `#include <common>\n${common}\nattribute vec2 track;`)
        .replace('#include <begin_vertex>', `${WORLD_POS_VERTEX}\nvSnowTrack = track;`);
    }
    shader.vertexShader = vertex;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${common}
${SHADING_GLSL}
uniform vec3 uSnowColor;
uniform vec3 uSnowPale;
uniform vec3 uShadowColor;
uniform vec3 uPackedColor;
uniform vec3 uRimColor;
uniform float uRoadPale;
uniform float uFieldPale;
uniform float uRoadMottle;
uniform float uWrap;
uniform float uRim;
uniform float uRimPower;
uniform float uPackedTint;
uniform float uGrain;
uniform float uGrainRange;
uniform float uSparkle;
uniform float uSparkleRange;
uniform float uBumpRange;
uniform float uNearFrom;
uniform float uNearTo;
#ifdef SNOW_NEAR
varying vec3 vNearRight;
varying vec3 vNearFwd;
#endif`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
${
  kind === 'road'
    ? `// 近くの路面（NearSnow）が覆う範囲は描かない（凹みが平らな道路に隠れないように）
if (vSnowTrack.y > uNearFrom + 0.05 && vSnowTrack.y < uNearTo - 0.05
  && abs(vSnowTrack.x - nearShift(vSnowTrack.y)) < uNearHalf) discard;`
    : ''
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
// 日向の雪の色の、ペールブルーの割合（REQ-SNOW-07）。道路と道の外で変え、ムラを足す
float snowPaleK;
{
  vec2 tr = vSnowTrack;
  float n = snowNoise(tr * vec2(0.6, 0.12)) + 0.5 * snowNoise(tr * vec2(2.3, 0.8)) - 0.75;
  #ifdef SNOW_ROAD
    snowPaleK = uRoadPale + n * uRoadMottle;
  #else
    snowPaleK = uFieldPale + n * uRoadMottle * 0.5;
  #endif
  diffuseColor.rgb = mix(uSnowColor, uSnowPale, clamp(snowPaleK, 0.0, 1.0));
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float snowR = 0.0; // 押し固め（動的圧雪の R。近くの路面だけ）
float snowDist = length(vSnowWorld - cameraPosition);
{
  // 凹凸の陰影：高さ h の傾きで法線を傾ける。遠くは消す（ちらつき防止）
  float dist = length(vSnowWorld - cameraPosition);
  float lumpK = uLumpHeight * (1.0 - smoothstep(uBumpRange * 0.5, uBumpRange, dist));
  #ifdef SNOW_NEAR
    bool bumpy = true;
  #else
    bool bumpy = lumpK > 0.0;
  #endif
  if (bumpy) {
    vec2 tr = vSnowTrack;
    const float e = 0.03;
    #ifdef SNOW_NEAR
      // 動的圧雪の傾きは、その点・横に1マス・前に1マスの3回読んだ差で（有限差分）、
      // でこぼこの傾きは 3cm の差で求める
      vec2 fc = uFieldInfo.zw;
      vec2 field = snowFieldAt(tr);
      snowR = field.x;
      float packed = field.x;
      float hF = snowFieldHeight(field);
      float hxF = (snowFieldHeight(snowFieldAt(tr + vec2(fc.x, 0.0))) - hF) / fc.x;
      float hsF = (snowFieldHeight(snowFieldAt(tr + vec2(0.0, fc.y))) - hF) / fc.y;
    #else
      float packed = 0.0;
      float hxF = 0.0;
      float hsF = 0.0;
    #endif
    float h0 = snowProcHeight(tr, lumpK, packed);
    float hx = (snowProcHeight(tr + vec2(e, 0.0), lumpK, packed) - h0) / e + hxF;
    float hs = (snowProcHeight(tr + vec2(0.0, e), lumpK, packed) - h0) / e + hsF;
    #ifdef SNOW_NEAR
      // 近くの路面は形を動かしているので、平らなときの向きを使う
      vec3 nx = normalize((viewMatrix * vec4(vNearRight, 0.0)).xyz);
      vec3 ns = normalize((viewMatrix * vec4(vNearFwd, 0.0)).xyz);
      normal = normalize(normal - hx * nx - hs * ns);
    #else
    // 道に沿った座標（横、距離）が増える向き（ビュー空間）を、画面上の微分から求める
    vec3 q0 = dFdx(-vViewPosition);
    vec3 q1 = dFdy(-vViewPosition);
    vec2 st0 = dFdx(tr);
    vec2 st1 = dFdy(tr);
    vec3 q1perp = cross(q1, normal);
    vec3 q0perp = cross(normal, q0);
    vec3 tx = q1perp * st0.x + q0perp * st1.x;
    vec3 ts = q1perp * st0.y + q0perp * st1.y;
    float lx = dot(tx, tx);
    float ls = dot(ts, ts);
    if (lx > 0.0 && ls > 0.0) {
      normal = normalize(normal - hx * tx * inversesqrt(lx) - hs * ts * inversesqrt(ls));
    }
    #endif
  }
}
{
  // 雪の粒（近くだけ）：約 5cm のワールド座標の値ノイズの傾きで、法線を少し傾ける
  float gk = uGrain * (1.0 - smoothstep(uGrainRange * 0.5, uGrainRange, snowDist)) * (1.0 - snowR);
  if (gk > 0.0) {
    vec2 p = vSnowWorld.xz / 0.05;
    float gx = snowNoise(p + vec2(0.35, 0.0)) - snowNoise(p - vec2(0.35, 0.0));
    float gz = snowNoise(p + vec2(0.0, 0.35)) - snowNoise(p - vec2(0.0, 0.35));
    vec3 wx = (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz;
    vec3 wz = (viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
    normal = normalize(normal - gk * (gx * wx + gz * wz));
  }
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  // もふもふのシェーディング（REQ-SNOW-07。ADR 0006）：three の光の計算の結果を置き換える
  vec3 upView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vec3 viewDir = normalize(vViewPosition);
  #if NUM_DIR_LIGHTS > 0
    vec3 sunDir = directionalLights[0].direction;
    vec3 sunCol = directionalLights[0].color;
  #else
    vec3 sunDir = upView;
    vec3 sunCol = vec3(0.0);
  #endif
  #if NUM_HEMI_LIGHTS > 0
    vec3 sky = getHemisphereLightIrradiance(hemisphereLights[0], normal);
    vec3 skyFlat = getHemisphereLightIrradiance(hemisphereLights[0], upView);
  #else
    vec3 sky = vec3(0.0);
    vec3 skyFlat = vec3(0.0);
  #endif
  float wrapD = snowWrapDiffuse(dot(normal, sunDir), uWrap);
  float flatD = max(snowWrapDiffuse(dot(upView, sunDir), uWrap), 0.05);
  // 日向の雪（アイボリー〜ペールブルー）。押し固めた所は暗く冷たい青に寄せる
  vec3 albedo = mix(diffuseColor.rgb, uPackedColor, snowPackedAmount(snowR, uPackedTint));
  // 太陽に背く面ほどアイスブルー
  vec3 shade = mix(uShadowColor, vec3(1.0), clamp(wrapD / flatD, 0.0, 1.0));
  vec3 col = albedo * shade * (sunCol * wrapD + sky) * RECIPROCAL_PI;
  // フレネルのリム光（未踏の雪に強く、押し固めた雪に弱く）
  float level = dot((sunCol * flatD + skyFlat) * RECIPROCAL_PI, vec3(0.2126, 0.7152, 0.0722));
  col += uRimColor * snowRimLight(dot(normal, viewDir), uRimPower, uRim, snowR) * level;
  // きらめき：6cm 角のマスごとに乱数で向けた小さな面が、ハーフベクトルに近いときだけ鋭く光る
  float sk = uSparkle * (1.0 - smoothstep(uSparkleRange * 0.6, uSparkleRange, snowDist));
  if (sk > 0.0) {
    vec2 g = vSnowWorld.xz / 0.06;
    vec2 cell = floor(g);
    vec3 r = vec3(snowHash(cell), snowHash(cell + 7.1), snowHash(cell + 3.7)) - 0.5;
    vec3 facet = normalize((viewMatrix * vec4(r.x * 3.0, 1.0, r.z * 3.0, 0.0)).xyz);
    vec2 spot = vec2(snowHash(cell + 1.3), snowHash(cell + 9.2)) * 0.6 + 0.2;
    float pt = 1.0 - smoothstep(0.05, 0.2, length(fract(g) - spot));
    vec3 hv = normalize(sunDir + viewDir);
    float sp = pow(max(dot(facet, hv), 0.0), 600.0) * step(0.0, r.y) * pt;
    col += sunCol * (sp * sk);
  }
  outgoingLight = col;
}
#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `snow-surface-${kind}`;
  material.needsUpdate = true;
  return material;
}
