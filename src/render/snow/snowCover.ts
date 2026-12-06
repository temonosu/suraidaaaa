import {
  Color,
  DataTexture,
  RGBAFormat,
  UnsignedByteType,
  Vector2,
  Vector4,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { categoryOf, type AssetId } from '../../config/assets.ts';
import type { SnowTuning } from '../../config/tuning.ts';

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
  /** 色は線形（シェーダーの中の色）。sRGB で指定した調整値を変換して入れる */
  readonly uSnowColor = { value: new Color() };
  readonly uSnowPale = { value: new Color() };
  readonly uShadowColor = { value: new Color() };
  readonly uPackedColor = { value: new Color() };
  readonly uRimColor = { value: new Color() };
  readonly uRoadPale = { value: 0 };
  readonly uFieldPale = { value: 0 };
  readonly uRoadMottle = { value: 0 };
  readonly uWrap = { value: 0 };
  readonly uRim = { value: 0 };
  readonly uRimPower = { value: 1 };
  readonly uPackedTint = { value: 0 };
  readonly uGrain = { value: 0 };
  readonly uGrainRange = { value: 0 };
  readonly uSparkle = { value: 0 };
  readonly uSparkleRange = { value: 0 };
  readonly uLumpHeight = { value: 0 };
  readonly uBumpRange = { value: 0 };
  readonly uSnowDepth = { value: 0 };
  readonly uRimHeight = { value: 0 };
  /** 近くの路面（NearSnow）が覆う、道に沿った距離の範囲。遠くの道路はここを描かない */
  readonly uNearFrom = { value: -1e9 };
  readonly uNearTo = { value: -1e9 };
  /** 近くの路面が覆う横の範囲（近くの路面の中心から ±m）。遠くの道路はここを描かない */
  readonly uNearHalf = { value: 1e9 };
  /**
   * ソリの近くの道の分岐（011 REQ-COURSE-12）：(from, to, approach, 広がりの最大)。広がりの最大が 0 なら分岐なし。
   * 近くの路面は、ソリのいる側（uNearSide）の道に合わせて横にずれる
   */
  readonly uFork = { value: new Vector4(0, 1, 1, 0) };
  readonly uNearSide = { value: 1 };
  /** 路肩：(edgeLift, edgeLiftWidth, edgeShade, edgeShadeWidth)（REQ-SNOW-02） */
  readonly uRoadEdge = { value: new Vector4() };
  /** (sheen, pushedBright, pushedRim, sunBoost)（REQ-SNOW-07） */
  readonly uSnowLight = { value: new Vector4() };
  /** (aoPacked, aoEdge, aoMin, shadeStart)（REQ-SNOW-07） */
  readonly uSnowAo = { value: new Vector4() };
  /** きらめき：(sparklePackedFade, shimmer, shimmerRange, 0) */
  readonly uSparkle2 = { value: new Vector4() };
  /** 足元：(groundAo, groundAoHeight, wallGrime, dampEdge)（REQ-SNOW-01） */
  readonly uGroundAo = { value: new Vector4() };
  /** 動的圧雪（REQ-SNOW-03, REQ-RIVAL-07）。NearSnow と遠くの道路（road）の両方で共有する */
  readonly uSnowField: { value: DataTexture } = {
    value: new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, RGBAFormat, UnsignedByteType),
  };
  readonly uFieldInfo = { value: new Vector4(3.5, 1, 0.1, 0.1) };
  readonly uFieldWindow = { value: new Vector2(1, 0) };
  /** ずらし量を固定した所の前の端（道に沿った距離 m）。これより後ろは動的圧雪の行の値（B・A）を使う（011 REQ-COURSE-12） */
  readonly uFieldFixedTo = { value: -1e9 };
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
    this.uSnowColor.value.setHex(t.snowColor);
    this.uSnowPale.value.setHex(t.snowPale);
    this.uShadowColor.value.setHex(t.shadowColor);
    this.uPackedColor.value.setHex(t.packedColor);
    this.uRimColor.value.setHex(t.rimColor);
    this.uRoadPale.value = t.roadPale;
    this.uFieldPale.value = t.fieldPale;
    this.uRoadMottle.value = t.roadMottle;
    this.uWrap.value = t.wrap;
    this.uRim.value = t.rim;
    this.uRimPower.value = t.rimPower;
    this.uPackedTint.value = t.packedTint;
    this.uGrain.value = t.grain;
    this.uGrainRange.value = t.grainRange;
    this.uSparkle.value = t.sparkle;
    this.uSparkleRange.value = t.sparkleRange;
    this.uLumpHeight.value = t.lumpHeight;
    this.uBumpRange.value = t.bumpRange;
    this.uSnowDepth.value = t.snowDepth;
    this.uRimHeight.value = t.rimHeight;
    this.uRoadEdge.value.set(t.edgeLift, t.edgeLiftWidth, t.edgeShade, t.edgeShadeWidth);
    this.uSnowLight.value.set(t.sheen, t.pushedBright, t.pushedRim, t.sunBoost);
    this.uSnowAo.value.set(t.aoPacked, t.aoEdge, t.aoMin, t.shadeStart);
    this.uSparkle2.value.set(t.sparklePackedFade, t.shimmer, t.shimmerRange, 0);
    this.uGroundAo.value.set(t.groundAo, t.groundAoHeight, t.wallGrime, t.dampEdge);
  }
}

/**
 * 雪を載せる物の足元の接地 AO（REQ-SNOW-01）：足元（高さ 0）で groundAo 倍、groundAoHeight m 以上で 1。
 * localY は物の座標での高さ（原点は底面の中心。assets.md）。applySnowCover の GLSL と同じ式
 */
export function groundShade(
  localY: number,
  t: Pick<SnowTuning, 'groundAo' | 'groundAoHeight'>,
): number {
  const u = Math.min(Math.max(localY / t.groundAoHeight, 0), 1);
  const s = u * u * (3 - 2 * u);
  return t.groundAo + (1 - t.groundAo) * s;
}

/** ワールド座標を渡すための頂点シェーダーの追加（インスタンスにも対応） */
export const WORLD_POS_PARS = /* glsl */ `
varying vec3 vSnowWorld;
varying float vSnowLocalY;
`;
export const WORLD_POS_VERTEX = /* glsl */ `
#include <begin_vertex>
{
  vSnowLocalY = transformed.y;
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
 * 雪の色は日向の雪の色（REQ-SNOW-07）。白飛びはトーンマッピング（REQ-SNOW-08）で抑える。
 */
export function applySnowCover(material: Material, u: SnowUniforms): Material {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, {
      uSnowCover: u.uSnowCover,
      uSnowEdge0: u.uSnowEdge0,
      uSnowEdge1: u.uSnowEdge1,
      uSnowColor: u.uSnowColor,
      uShadowColor: u.uShadowColor,
      uGroundAo: u.uGroundAo,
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
uniform vec3 uShadowColor;
uniform vec4 uGroundAo; // (足元の明るさの倍, 高さ m, 壁のムラ, 雪の縁の湿り)
${NOISE_GLSL}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec3 snowUpView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float snowUp = dot(normal, snowUpView);
  float snowN = snowNoise(vSnowWorld.xz * 1.7) + 0.5 * snowNoise(vSnowWorld.xz * 5.3);
  float snowAmt = uSnowCover * smoothstep(uSnowEdge0 - 0.12 * snowN, uSnowEdge1, snowUp);
  // 街の写実化：建物・塀・障害物の足元（接地付近）に自然な冷たい接地 AO と、壁面の微細な経年ムラを足す
  // 原点は底面の中心（assets.md）なので、物の座標の高さが足元からの高さ
  float groundAo = mix(uGroundAo.x, 1.0, smoothstep(0.0, uGroundAo.y, max(vSnowLocalY, 0.0)));
  float wallGrime = 1.0 - uGroundAo.z + uGroundAo.z * snowNoise(vSnowWorld.xz * 0.65 + vec2(vSnowWorld.y * 0.45));
  // 雪の縁のわずかな湿り・締まり（積雪境界のリアリティ）
  float dampEdge = smoothstep(0.05, 0.35, snowAmt) * (1.0 - smoothstep(0.35, 0.85, snowAmt));
  vec3 baseCol = diffuseColor.rgb * mix(uShadowColor * 0.85 + vec3(0.15), vec3(1.0), groundAo) * wallGrime;
  baseCol *= 1.0 - uGroundAo.w * dampEdge;
  diffuseColor.rgb = mix(baseCol, uSnowColor, snowAmt);
}`,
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
