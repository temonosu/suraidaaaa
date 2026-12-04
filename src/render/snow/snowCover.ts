import {
  Color,
  LinearSRGBColorSpace,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { categoryOf, type AssetId } from '../../config/assets.ts';
import type { SnowTuning } from '../../config/tuning.ts';
import { PALETTE_GLSL } from './palette.ts';

/** 上向きの面の雪を付けないアセット（道路と地面は snowSurface が受け持つ。電線は細すぎる） */
const NO_COVER: ReadonlySet<AssetId> = new Set<AssetId>([
  'env.road',
  'env.road-mark-stop',
  'env.snow-ground',
  'env.wires',
]);

/** 上向きの面に雪を付けるアセットか（REQ-SNOW-01）。背景と障害物だけ */
export function hasSnowCover(id: AssetId): boolean {
  const c = categoryOf(id);
  return (c === 'env' || c === 'obs') && !NO_COVER.has(id);
}

const smoothstep = (a: number, b: number, x: number): number => {
  const u = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return u * u * (3 - 2 * u);
};

/** 面の法線と「上」の内積 up から、雪の量（0..cover）を求める。シェーダーと同じ式（ノイズを除く） */
export function snowAmount(up: number, t: SnowTuning): number {
  return t.cover * smoothstep(t.coverEdge0, t.coverEdge1, up);
}

/** シェーダーで共有する uniform。調整値の変更は sync() で反映する */
export class SnowUniforms {
  readonly uSnowCover = { value: 0 };
  readonly uSnowEdge0 = { value: 0 };
  readonly uSnowEdge1 = { value: 1 };
  readonly uSnowColor = { value: new Color() };
  /** 雪の配色（REQ-SNOW-07）。sRGB の値のまま入れる（シェーダーで補間してから線形に直す） */
  readonly uPalette = { value: [0, 1, 2, 3, 4].map(() => new Color()) };
  readonly uBand = { value: 0 };
  readonly uBandSoft = { value: 0 };
  readonly uBandStrength = { value: 0 };
  readonly uShadeRange = { value: 0 };
  readonly uCavityTone = { value: 0 };
  readonly uCavityDepth = { value: 0 };
  readonly uContourLine = { value: 0 };
  readonly uGrain = { value: 0 };
  readonly uGrainRange = { value: 0 };
  readonly uSheen = { value: 0 };
  readonly uRoadTone = { value: 0 };
  readonly uFieldTone = { value: 0 };
  readonly uCoverTone = { value: 0 };
  readonly uCoverRamp = { value: 0 };
  readonly uRoadMottle = { value: 0 };
  readonly uSparkle = { value: 0 };
  readonly uSparkleRange = { value: 0 };
  readonly uLumpHeight = { value: 0 };
  readonly uBumpRange = { value: 0 };
  /** 近くの路面（NearSnow）が覆う、道に沿った距離の範囲。遠くの道路はここを描かない */
  readonly uNearFrom = { value: -1e9 };
  readonly uNearTo = { value: -1e9 };
  private readonly t: SnowTuning;

  constructor(t: SnowTuning) {
    this.t = t;
    this.sync();
  }

  sync(): void {
    const t = this.t;
    this.uSnowCover.value = t.cover;
    this.uSnowEdge0.value = t.coverEdge0;
    this.uSnowEdge1.value = t.coverEdge1;
    // 色は sRGB で指定し、シェーダーの中（線形）に合わせる
    this.uSnowColor.value.setHex(t.snowColor);
    const pal = this.uPalette.value;
    for (let i = 0; i < pal.length; i++) {
      const hex = t.palette[Math.min(i, t.palette.length - 1)] ?? t.snowColor;
      (pal[i] as Color).setHex(hex, LinearSRGBColorSpace);
    }
    this.uBand.value = t.band;
    this.uBandSoft.value = t.bandSoft;
    this.uBandStrength.value = t.bandStrength;
    this.uShadeRange.value = t.shadeRange;
    this.uCavityTone.value = t.cavityTone;
    this.uCavityDepth.value = t.cavityDepth;
    this.uContourLine.value = t.contourLine;
    this.uGrain.value = t.grain;
    this.uGrainRange.value = t.grainRange;
    this.uSheen.value = t.sheen;
    this.uRoadTone.value = t.roadTone;
    this.uFieldTone.value = t.fieldTone;
    this.uCoverTone.value = t.coverTone;
    this.uCoverRamp.value = t.coverRamp;
    this.uRoadMottle.value = t.roadMottle;
    this.uSparkle.value = t.sparkle;
    this.uSparkleRange.value = t.sparkleRange;
    this.uLumpHeight.value = t.lumpHeight;
    this.uBumpRange.value = t.bumpRange;
  }
}

/** ワールド座標を渡すための頂点シェーダーの追加（インスタンスにも対応） */
export const WORLD_POS_PARS = /* glsl */ `
varying vec3 vSnowWorld;
`;
export const WORLD_POS_VERTEX = /* glsl */ `
#include <begin_vertex>
{
  vec4 snowWp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    snowWp = instanceMatrix * snowWp;
  #endif
  vSnowWorld = (modelMatrix * snowWp).xyz;
}
`;

/** 値ノイズ（雪の縁やムラ用） */
export const NOISE_GLSL = /* glsl */ `
// 三角関数を使わない軽いハッシュ（スマホの GPU でも安い）
float snowHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float snowNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  // 5次の補間（傾きも滑らか。陰影に格子のマス目が出ないように）
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = snowHash(i);
  float b = snowHash(i + vec2(1.0, 0.0));
  float c = snowHash(i + vec2(0.0, 1.0));
  float d = snowHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;

/**
 * マテリアルに、上向きの面の雪を足す（REQ-SNOW-01。012 design）。
 * 法線と「上」の内積から雪の量を求め、光の計算の前に拡散色を雪の色に寄せる。
 * 光の計算のあと、雪の量 × coverRamp の割合でパレットの色に置き換える（REQ-SNOW-07）。
 */
export function applySnowCover(material: Material, u: SnowUniforms): Material {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, {
      uSnowCover: u.uSnowCover,
      uSnowEdge0: u.uSnowEdge0,
      uSnowEdge1: u.uSnowEdge1,
      uSnowColor: u.uSnowColor,
      uPalette: u.uPalette,
      uBand: u.uBand,
      uBandSoft: u.uBandSoft,
      uBandStrength: u.uBandStrength,
      uShadeRange: u.uShadeRange,
      uCavityTone: u.uCavityTone,
      uCoverTone: u.uCoverTone,
      uCoverRamp: u.uCoverRamp,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WORLD_POS_PARS}`)
      .replace('#include <begin_vertex>', WORLD_POS_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${WORLD_POS_PARS}
uniform float uSnowCover;
uniform float uSnowEdge0;
uniform float uSnowEdge1;
uniform vec3 uSnowColor;
uniform float uCoverTone;
uniform float uCoverRamp;
${PALETTE_GLSL}
${NOISE_GLSL}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
vec3 snowUpView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
float snowAmt;
{
  float snowUp = dot(normal, snowUpView);
  float snowN = snowNoise(vSnowWorld.xz * 1.7) + 0.5 * snowNoise(vSnowWorld.xz * 5.3);
  snowAmt = uSnowCover * smoothstep(uSnowEdge0 - 0.12 * snowN, uSnowEdge1, snowUp);
  diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, snowAmt);
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  // 光の計算のあと、雪の所をパレットの色に置き換える（REQ-SNOW-07）
  #if NUM_DIR_LIGHTS > 0
    vec3 sunDir = directionalLights[0].direction;
    float lit = clamp(dot(normal, sunDir) / max(dot(snowUpView, sunDir), 0.05), 0.0, 1.0);
  #else
    float lit = 1.0;
  #endif
  float tone = snowBandTone(snowToneOf(uCoverTone, lit, 0.0));
  outgoingLight = mix(outgoingLight, snowSrgbToLinear(snowPaletteAt(tone)), snowAmt * uCoverRamp);
}
#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => 'snow-cover';
  material.needsUpdate = true;
  return material;
}

/** ModelFactory の decorate に渡す、上向きの面の雪（REQ-SNOW-01） */
export function snowCoverDecorator(u: SnowUniforms): {
  applies(id: AssetId): boolean;
  apply(material: Material): Material;
} {
  return {
    applies: hasSnowCover,
    apply: (material) => applySnowCover(material.clone(), u),
  };
}
