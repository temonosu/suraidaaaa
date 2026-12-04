import type { IUniform, Material, WebGLProgramParametersWithUniforms } from 'three';
import { PALETTE_GLSL } from './palette.ts';
import { NOISE_GLSL, type SnowUniforms, WORLD_POS_PARS, WORLD_POS_VERTEX } from './snowCover.ts';

/** road：遠くの道路（圧雪）、field：道の外（新雪）、near：近くの路面（形も動かす。REQ-SNOW-06） */
export type SnowSurfaceKind = 'road' | 'field' | 'near';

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
uniform sampler2D uSnowField;  // 動的なハイトマップ（REQ-SNOW-03）。縦は繰り返し
uniform vec4 uFieldInfo;       // (道幅の半分, 輪の長さ m, 横の1マス m, 縦の1マス m)
uniform vec2 uFieldWindow;     // 値を描いてよい、道に沿った距離の範囲
uniform vec2 uSledPos;         // (道に沿った距離, 横位置)

// ハイトマップの値（m）。範囲の外は 0、古い端は薄くする
float snowFieldAt(vec2 tr) {
  if (tr.y < uFieldWindow.x || tr.y > uFieldWindow.y) return 0.0;
  float fade = smoothstep(uFieldWindow.x, uFieldWindow.x + 1.0, tr.y);
  vec2 uv = vec2((tr.x + uFieldInfo.x) / (2.0 * uFieldInfo.x), tr.y / uFieldInfo.y);
  return texture2D(uSnowField, uv).r * fade;
}
// ソリの真下で 0（平らにならす）、離れると 1
float snowFlatten(vec2 tr) {
  vec2 d = vec2((tr.x - uSledPos.y) / 1.0, (tr.y - uSledPos.x) / 1.6);
  return 1.0 - exp(-dot(d, d) * 2.0);
}
#endif

// でこぼこ（手続きで作る高さ）。packed は押し固めた割合（固めた所は滑らか）
float snowProcHeight(vec2 tr, float lumpK, float packed) {
  float h = lumpK * snowLump(tr);
  #ifdef SNOW_NEAR
    h *= snowFlatten(tr) * (1.0 - packed);
  #endif
  return h;
}
float snowPacked(float field) {
  return clamp(-field / 0.03, 0.0, 1.0);
}
`;

function defines(kind: SnowSurfaceKind): string {
  if (kind === 'near') return '#define SNOW_ROAD\n#define SNOW_NEAR';
  return kind === 'road' ? '#define SNOW_ROAD' : '';
}

/** 近くの路面の頂点：行ごとの中心・向き・勾配をテクスチャから読み、雪の高さだけ上下に動かす */
const NEAR_VERTEX_PARS = /* glsl */ `
attribute vec2 nearCell;           // (横位置 m, 行の番号)
uniform highp sampler2D uNearRows; // 行 r の (x, y, z, 向き) と、2段目に勾配
uniform float uNearFrom;
uniform float uNearTo;
uniform float uNearStep;
uniform float uNearFade;
uniform float uRoadHalf;
varying vec3 vNearRight;
varying vec3 vNearFwd;
`;

const NEAR_NORMAL = /* glsl */ `
ivec2 nearTexel = ivec2(int(nearCell.y + 0.5), 0);
vec4 nearRow = texelFetch(uNearRows, nearTexel, 0);
float nearGrade = texelFetch(uNearRows, nearTexel + ivec2(0, 1), 0).x;
float nearC = cos(nearRow.w);
float nearS = sin(nearRow.w);
vec3 objectNormal = normalize(vec3(-nearS * nearGrade, 1.0, nearC * nearGrade));
// 平らなときの、横と前の向き（ワールド）。陰影の向きはこれで決める（凹ませた三角形からは求めない）
vNearRight = vec3(nearC, 0.0, nearS);
vNearFwd = normalize(vec3(nearS, nearGrade, -nearC));
`;

const NEAR_POSITION = /* glsl */ `
vec2 nearTr = vec2(nearCell.x, uNearFrom + nearCell.y * uNearStep);
vec3 transformed = vec3(nearRow.x + nearCell.x * nearC, nearRow.y, nearRow.z + nearCell.x * nearS);
// 範囲の端（後ろ、前、道の端）では平らに戻し、遠くの道路と土手につなぐ
float nearK = (1.0 - smoothstep(uRoadHalf - 0.45, uRoadHalf, abs(nearTr.x)))
  * smoothstep(uNearFrom, uNearFrom + 0.6, nearTr.y)
  * (1.0 - smoothstep(uNearTo - uNearFade, uNearTo, nearTr.y));
float nearField = snowFieldAt(nearTr);
float nearH = snowProcHeight(nearTr, uLumpHeight, snowPacked(nearField)) + nearField;
transformed.y += nearH * nearK;
vSnowTrack = nearTr;
vSnowWorld = transformed; // メッシュはワールド座標のまま置く
`;

/**
 * 雪の地面の質感（REQ-SNOW-02、06。012 design「路面の質感」「近くの路面の形」）。
 * road と field はジオメトリの `track` 属性（横位置 m、道に沿った距離 m）を使う。
 * near は NearSnow のジオメトリと、extra の uniform（行のテクスチャ、ソリの溝の表）を使う。
 * 色は光の計算を使わず、パレット・帯・質感の細部で決める（REQ-SNOW-07。012 design「雪の配色と質感」）。
 * MeshLambertMaterial に使う。
 */
export function applySnowSurface(
  material: Material,
  kind: SnowSurfaceKind,
  u: SnowUniforms,
  extra: Record<string, IUniform> = {},
): Material {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, {
      uPalette: u.uPalette,
      uBand: u.uBand,
      uBandSoft: u.uBandSoft,
      uBandStrength: u.uBandStrength,
      uShadeRange: u.uShadeRange,
      uCavityTone: u.uCavityTone,
      uCavityDepth: u.uCavityDepth,
      uContourLine: u.uContourLine,
      uGrain: u.uGrain,
      uGrainRange: u.uGrainRange,
      uSheen: u.uSheen,
      uRoadTone: u.uRoadTone,
      uFieldTone: u.uFieldTone,
      uRoadMottle: u.uRoadMottle,
      uSparkle: u.uSparkle,
      uSparkleRange: u.uSparkleRange,
      uLumpHeight: u.uLumpHeight,
      uBumpRange: u.uBumpRange,
      uNearFrom: u.uNearFrom,
      uNearTo: u.uNearTo,
      ...extra,
    });
    const common = `${defines(kind)}
${WORLD_POS_PARS}
varying vec2 vSnowTrack;
${NOISE_GLSL}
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
${PALETTE_GLSL}
uniform float uCavityDepth;
uniform float uContourLine;
uniform float uGrain;
uniform float uGrainRange;
uniform float uSheen;
uniform float uRoadTone;
uniform float uFieldTone;
uniform float uRoadMottle;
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
if (vSnowTrack.y > uNearFrom + 0.05 && vSnowTrack.y < uNearTo - 0.05) discard;`
    : ''
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
// パレット上の基本の位置（REQ-SNOW-07）。道路（圧雪）と道の外（新雪）で変え、ムラを足す
float snowBase;
{
  vec2 tr = vSnowTrack;
  float n = snowNoise(tr * vec2(0.6, 0.12)) + 0.5 * snowNoise(tr * vec2(2.3, 0.8)) - 0.75;
  #ifdef SNOW_ROAD
    snowBase = uRoadTone + n * uRoadMottle;
  #else
    snowBase = uFieldTone + n * uRoadMottle * 0.5;
  #endif
  diffuseColor.rgb = snowSrgbToLinear(snowPaletteAt(snowBase));
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float snowFieldV = 0.0; // ハイトマップの値（近くの路面だけ。凹みの奥の色に使う）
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
      // ハイトマップの傾きは1マスずらした差で、でこぼこの傾きは 3cm の差で求める
      float field = snowFieldAt(tr);
      snowFieldV = field;
      float packed = snowPacked(field);
      vec2 fc = uFieldInfo.zw;
      float hxF = (snowFieldAt(tr + vec2(fc.x, 0.0)) - snowFieldAt(tr - vec2(fc.x, 0.0))) / (2.0 * fc.x);
      float hsF = (snowFieldAt(tr + vec2(0.0, fc.y)) - snowFieldAt(tr - vec2(0.0, fc.y))) / (2.0 * fc.y);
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
// 帯と線は粒を足す前の法線で決める（粒で帯の境目がうねらないように）
vec3 snowSmoothNormal = normal;
{
  // 雪の粒（近くだけ）：約 5cm のワールド座標の値ノイズの傾きで、法線を少し傾ける
  float gk = uGrain * (1.0 - smoothstep(uGrainRange * 0.5, uGrainRange, snowDist));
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
  // 雪の色（REQ-SNOW-07。ADR 0005）：光の計算の結果は使わず、パレットの色を出す
  vec3 upView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  #if NUM_DIR_LIGHTS > 0
    vec3 sunDir = directionalLights[0].direction;
  #else
    vec3 sunDir = upView;
  #endif
  // 平らな面で 1、太陽に背くほど 0
  float refK = max(dot(upView, sunDir), 0.05);
  float lit = clamp(dot(snowSmoothNormal, sunDir) / refK, 0.0, 1.0);
  float litGrain = clamp(dot(normal, sunDir) / refK, 0.0, 1.0);
  float cavity = smoothstep(0.0, max(uCavityDepth, 1e-3), -snowFieldV);
  float tone = snowToneOf(snowBase, lit, cavity);
  // トゥーン：明るさの帯と、帯の境目の淡い線。粒の明暗は帯のあとに連続した差として足す
  float banded = snowBandTone(tone) + (lit - litGrain) * uShadeRange;
  vec3 col = snowPaletteAt(banded);
  col = mix(col, uPalette[0], snowContour(tone) * uContourLine);
  col = snowSrgbToLinear(col);
  // 照り返し：斜めから見るほど、パレットの 50% の色（空の色）に寄せる
  vec3 viewDir = normalize(vViewPosition);
  float fres = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 5.0);
  col = mix(col, snowSrgbToLinear(uPalette[2]), fres * uSheen);
  // きらめき：6cm 角のマスごとに乱数で向けた小さな面が、太陽と視線の中間の向きに近いときだけ光る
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
    col += snowSrgbToLinear(uPalette[0]) * sp * sk;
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
