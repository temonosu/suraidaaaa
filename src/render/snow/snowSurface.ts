import type { Material, WebGLProgramParametersWithUniforms } from 'three';
import { NOISE_GLSL, type SnowUniforms, WORLD_POS_PARS, WORLD_POS_VERTEX } from './snowCover.ts';

export type SnowSurfaceKind = 'road' | 'field';

/** 雪の高さ（m）。道に沿った座標 tr（横位置 m、距離 m）で求める（012 design「凹凸の陰影」） */
const HEIGHT_GLSL = /* glsl */ `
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
float snowLump(vec2 tr) {
  #ifdef SNOW_ROAD
    return snowNoise(tr * vec2(2.6, 1.9)) + 0.5 * snowNoise(tr * vec2(6.3, 5.1)) - 0.75;
  #else
    // 道の外：長い波長の吹きだまり
    return 1.5 * (snowNoise(tr * vec2(0.45, 0.3)) + 0.5 * snowNoise(tr * vec2(1.6, 1.3)) - 0.75);
  #endif
}
`;

/**
 * 道路（圧雪）と道の外（新雪）の質感（REQ-SNOW-02。012 design「路面の質感」）。
 * ジオメトリの `track` 属性（横位置 m、道に沿った距離 m）を使う。
 */
export function applySnowSurface(
  material: Material,
  kind: SnowSurfaceKind,
  u: SnowUniforms,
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
      uRelief: u.uRelief,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
${WORLD_POS_PARS}
attribute vec2 track;
varying vec2 vSnowTrack;`,
      )
      .replace('#include <begin_vertex>', `${WORLD_POS_VERTEX}\nvSnowTrack = track;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${kind === 'road' ? '#define SNOW_ROAD' : ''}
${WORLD_POS_PARS}
varying vec2 vSnowTrack;
uniform vec3 uRoadColor;
uniform vec3 uFieldColor;
uniform float uRoadMottle;
uniform float uRutOffset;
uniform float uRutWidth;
uniform float uRutDarken;
uniform float uSparkle;
uniform float uSparkleRange;
uniform float uRutDepth;
uniform float uLumpHeight;
uniform float uBumpRange;
uniform float uRelief;
${NOISE_GLSL}
${HEIGHT_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec2 tr = vSnowTrack;
  float n = snowNoise(tr * vec2(0.6, 0.12)) + 0.5 * snowNoise(tr * vec2(2.3, 0.8)) - 0.75;
  #ifdef SNOW_ROAD
    vec3 c = uRoadColor * (1.0 + n * uRoadMottle * 2.0);
    // 車のわだち：中心から ±uRutOffset の2本。溝の深いところほど暗く、少し青く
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
  if (lumpK + rutK > 0.0) {
    vec2 tr = vSnowTrack;
    const float e = 0.03;
    float hx = 0.0;
    float hs = 0.0;
    if (lumpK > 0.0) {
      float l0 = snowLump(tr);
      hx += lumpK * (snowLump(tr + vec2(e, 0.0)) - l0) / e;
      hs += lumpK * (snowLump(tr + vec2(0.0, e)) - l0) / e;
    }
    #ifdef SNOW_ROAD
      if (rutK > 0.0) {
        float wob = snowRutWob(tr.y);
        float var_ = 0.6 + 0.4 * snowNoise(vec2(tr.y * 0.4, tr.x * 3.0));
        float r0 = snowRutShape(tr.x, wob);
        hx += rutK * var_ * (snowRutShape(tr.x + e, wob) - r0) / e;
        hs += rutK * var_ * (snowRutShape(tr.x, snowRutWob(tr.y + e)) - r0) / e;
      }
    #endif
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
  }
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#if NUM_DIR_LIGHTS > 0
{
  // トゥーンの陰影の段に埋もれる小さな凹凸にも、太陽の向きで滑らかな明暗を足す
  vec3 sunDir = directionalLights[0].direction;
  float relief = dot(normal, sunDir) - dot(nonPerturbedNormal, sunDir);
  outgoingLight *= 1.0 + uRelief * relief;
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
