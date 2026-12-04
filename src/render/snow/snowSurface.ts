import type { Material, WebGLProgramParametersWithUniforms } from 'three';
import { NOISE_GLSL, type SnowUniforms, WORLD_POS_PARS, WORLD_POS_VERTEX } from './snowCover.ts';

export type SnowSurfaceKind = 'road' | 'field';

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
${NOISE_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec2 tr = vSnowTrack;
  float n = snowNoise(tr * vec2(0.6, 0.12)) + 0.5 * snowNoise(tr * vec2(2.3, 0.8)) - 0.75;
  #ifdef SNOW_ROAD
    vec3 c = uRoadColor * (1.0 + n * uRoadMottle * 2.0);
    // 車のわだち：中心から ±uRutOffset の2本。道に沿ってゆるく揺らす
    float wob = 0.18 * sin(tr.y * 0.045) + 0.25 * (snowNoise(vec2(tr.y * 0.06, 3.0)) - 0.5);
    float d = abs(abs(tr.x - wob) - uRutOffset);
    float rut = 1.0 - smoothstep(uRutWidth * 0.2, uRutWidth * 0.5, d);
    rut *= 0.6 + 0.4 * snowNoise(vec2(tr.y * 0.4, tr.x * 3.0));
    c = mix(c, c * vec3(0.9, 0.94, 1.0) - uRutDarken, rut);
  #else
    vec3 c = uFieldColor * (1.0 + n * uRoadMottle);
  #endif
  diffuseColor.rgb = max(c, vec3(0.0));
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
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
