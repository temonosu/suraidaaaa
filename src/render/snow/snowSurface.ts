import type { IUniform, Material, WebGLProgramParametersWithUniforms } from 'three';
import { NOISE_GLSL, type SnowUniforms, WORLD_POS_PARS, WORLD_POS_VERTEX } from './snowCover.ts';

/** road：遠くの道路（圧雪）、field：道の外（新雪）、near：近くの路面（形も動かす。REQ-SNOW-06） */
export type SnowSurfaceKind = 'road' | 'field' | 'near';

/** 頂点とフラグメントの両方で使う、雪の高さ（m）。tr は道に沿った座標（横位置 m、距離 m） */
const HEIGHT_GLSL = /* glsl */ `
uniform float uRutOffset;
uniform float uRutWidth;
uniform float uRutDepth;
uniform float uLumpHeight;

// わだちを道に沿ってゆるく揺らす量（横位置 m）
float snowRutWob(float s) {
  return 0.18 * sin(s * 0.045) + 0.25 * (snowNoise(vec2(s * 0.06, 3.0)) - 0.5);
}
// わだちの中心で -1、溝の両側の盛り上がりで +0.45
float snowRutShape(float x, float wob) {
  float d = abs(abs(x - wob) - uRutOffset);
  float w = max(uRutWidth, 0.01);
  float groove = exp(-pow(d / (w * 0.3), 2.0));
  float ridge = exp(-pow((d - w * 0.62) / (w * 0.2), 2.0));
  return ridge * 0.45 - groove;
}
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

// でこぼことわだち（手続きで作る高さ）。packed は押し固めた割合（固めた所は滑らか）
float snowProcHeight(vec2 tr, float lumpK, float rutK, float packed) {
  float h = lumpK * snowLump(tr);
  #ifdef SNOW_ROAD
    float rutVar = 0.6 + 0.4 * snowNoise(vec2(tr.y * 0.4, tr.x * 3.0));
    h += rutK * rutVar * snowRutShape(tr.x, snowRutWob(tr.y));
  #endif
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
float nearH = snowProcHeight(nearTr, uLumpHeight, uRutDepth, snowPacked(nearField)) + nearField;
transformed.y += nearH * nearK;
vSnowTrack = nearTr;
vSnowWorld = transformed; // メッシュはワールド座標のまま置く
`;

/**
 * 雪の地面の質感（REQ-SNOW-02、06。012 design「路面の質感」「近くの路面の形」）。
 * road と field はジオメトリの `track` 属性（横位置 m、道に沿った距離 m）を使う。
 * near は NearSnow のジオメトリと、extra の uniform（行のテクスチャ、ソリの溝の表）を使う。
 * 柔らかい陰影にするため、MeshLambertMaterial に使う。
 */
export function applySnowSurface(
  material: Material,
  kind: SnowSurfaceKind,
  u: SnowUniforms,
  extra: Record<string, IUniform> = {},
): Material {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, {
      uRoadColor: u.uRoadColor,
      uFieldColor: u.uFieldColor,
      uRoadMottle: u.uRoadMottle,
      uRutOffset: u.uRutOffset,
      uRutWidth: u.uRutWidth,
      uRutDarken: u.uRutDarken,
      uSparkle: u.uSparkle,
      uSparkleRange: u.uSparkleRange,
      uRutDepth: u.uRutDepth,
      uLumpHeight: u.uLumpHeight,
      uBumpRange: u.uBumpRange,
      uShadeTint: u.uShadeTint,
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
uniform vec3 uRoadColor;
uniform vec3 uFieldColor;
uniform float uRoadMottle;
uniform float uRutDarken;
uniform float uSparkle;
uniform float uSparkleRange;
uniform float uBumpRange;
uniform vec3 uShadeTint;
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
{
  vec2 tr = vSnowTrack;
  float n = snowNoise(tr * vec2(0.6, 0.12)) + 0.5 * snowNoise(tr * vec2(2.3, 0.8)) - 0.75;
  #ifdef SNOW_ROAD
    vec3 c = uRoadColor * (1.0 + n * uRoadMottle * 2.0);
    // 車のわだち：溝の深いところほど暗く、少し青く
    float rut = max(-snowRutShape(tr.x, snowRutWob(tr.y)), 0.0);
    rut *= 0.6 + 0.4 * snowNoise(vec2(tr.y * 0.4, tr.x * 3.0));
    c = mix(c, c * vec3(0.9, 0.94, 1.0) - uRutDarken, rut);
  #else
    vec3 c = uFieldColor * (1.0 + n * uRoadMottle);
  #endif
  diffuseColor.rgb = max(c, vec3(0.0));
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  // 凹凸の陰影：高さ h の傾きで法線を傾ける。遠くは消す（ちらつき防止）
  float dist = length(vSnowWorld - cameraPosition);
  float lumpK = uLumpHeight * (1.0 - smoothstep(uBumpRange * 0.5, uBumpRange, dist));
  #ifdef SNOW_ROAD
    float rutK = uRutDepth * (1.0 - smoothstep(uBumpRange, uBumpRange * 2.0, dist));
  #else
    float rutK = 0.0;
  #endif
  #ifdef SNOW_NEAR
    bool bumpy = true;
  #else
    bool bumpy = lumpK + rutK > 0.0;
  #endif
  if (bumpy) {
    vec2 tr = vSnowTrack;
    const float e = 0.03;
    #ifdef SNOW_NEAR
      // ハイトマップの傾きは1マスずらした差で、でこぼこの傾きは 3cm の差で求める
      float field = snowFieldAt(tr);
      float packed = snowPacked(field);
      vec2 fc = uFieldInfo.zw;
      float hxF = (snowFieldAt(tr + vec2(fc.x, 0.0)) - snowFieldAt(tr - vec2(fc.x, 0.0))) / (2.0 * fc.x);
      float hsF = (snowFieldAt(tr + vec2(0.0, fc.y)) - snowFieldAt(tr - vec2(0.0, fc.y))) / (2.0 * fc.y);
    #else
      float packed = 0.0;
      float hxF = 0.0;
      float hsF = 0.0;
    #endif
    float h0 = snowProcHeight(tr, lumpK, rutK, packed);
    float hx = (snowProcHeight(tr + vec2(e, 0.0), lumpK, rutK, packed) - h0) / e + hxF;
    float hs = (snowProcHeight(tr + vec2(0.0, e), lumpK, rutK, packed) - h0) / e + hsF;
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
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#if NUM_DIR_LIGHTS > 0
{
  // 青みの陰：平らな地面より太陽に背いた面ほど、陰の色に寄せる
  vec3 sunDir = directionalLights[0].direction;
  vec3 upView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float refK = max(dot(upView, sunDir), 0.05);
  float lit = clamp(dot(normal, sunDir) / refK, 0.0, 1.0);
  outgoingLight *= mix(uShadeTint, vec3(1.0), lit);
}
#endif
{
  // きらめき：0.15m 角のまれなマスに小さな粒。カメラが動くと瞬く。遠くは消す
  vec2 g = vSnowWorld.xz / 0.15;
  vec2 cell = floor(g);
  float h = snowHash(cell);
  vec2 spot = vec2(snowHash(cell + 7.1), snowHash(cell + 3.7));
  float dot_ = 1.0 - smoothstep(0.08, 0.16, length(fract(g) - spot));
  float tw = snowHash(cell + floor(cameraPosition.xz * 0.7) * 0.37);
  float dist = length(vSnowWorld - cameraPosition);
  float sp = step(0.975, h) * step(0.55, tw) * dot_;
  sp *= 1.0 - smoothstep(uSparkleRange * 0.6, uSparkleRange, dist);
  outgoingLight += vec3(sp * uSparkle);
}
#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `snow-surface-${kind}`;
  material.needsUpdate = true;
  return material;
}
