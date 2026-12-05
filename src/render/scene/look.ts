import {
  ACESFilmicToneMapping,
  CustomToneMapping,
  SRGBColorSpace,
  ShaderChunk,
  Vector4,
  type ToneMapping,
} from 'three';
import type { LightTuning } from '../../config/tuning.ts';

/**
 * 描画全体の色と光（REQ-SNOW-08。012 design「色と光」、ADR 0006）。
 * 雪が白飛びしないよう ACES Filmic のトーンマッピングを掛け、露出を抑えめにする。
 * そのあとに、写真のような澄んだ色の仕上げ（lookGrade）を、トーンマッピングの式の中で掛ける（後処理のパスは足さない）
 */

/** applyLook が触るレンダラーの部分（テストでは普通のオブジェクトを渡せる） */
export interface LookTarget {
  toneMapping: ToneMapping;
  toneMappingExposure: number;
  outputColorSpace: string;
}

/** 色の仕上げの値（REQ-SNOW-08） */
export type LookGrade = Pick<
  LightTuning,
  'gradeContrast' | 'gradeSaturation' | 'gradeGlow' | 'gradeGlowStart'
>;

/** 後処理のシェーダーへ渡す、色の仕上げの値（contrast, saturation, glow, glowStart）。applyLook が更新する */
export const gradeUniform = { value: new Vector4(0, 1, 0, 1) };

/**
 * 色の仕上げの GLSL。c はトーンマッピング後の線形の色（0..1）。表示の明るさ（ガンマ 2 の近似。pow より軽い）で、
 * 明るい所の暖かい肩 → 黒を締める S 字のコントラスト → 彩度、の順に掛け、線形に戻す。
 * g = (contrast, saturation, glow, glowStart)。gradeColor と同じ式
 */
export const GRADE_GLSL = /* glsl */ `
vec3 lookGrade(vec3 c, vec4 g) {
  vec3 d = sqrt(clamp(c, 0.0, 1.0));
  float y0 = dot(d, vec3(0.2126, 0.7152, 0.0722));
  d = clamp(d + d * (smoothstep(g.w, 1.02, y0) * g.z) * vec3(1.03, 1.0, 0.96), 0.0, 1.0);
  d = mix(d, d * d * (3.0 - 2.0 * d), g.x);
  float y = dot(d, vec3(0.2126, 0.7152, 0.0722));
  d = clamp(mix(vec3(y), d, g.y), 0.0, 1.0);
  return d * d;
}
`;

const smooth = (a: number, b: number, x: number): number => {
  const u = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return u * u * (3 - 2 * u);
};
const clamp01 = (x: number): number => Math.min(Math.max(x, 0), 1);
const luma = (c: readonly number[]): number =>
  0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);

/** GRADE_GLSL と同じ式（テスト用）。線形の色（0..1）を受け取り、線形の色を返す */
export function gradeColor(
  rgb: readonly [number, number, number],
  t: LookGrade,
): [number, number, number] {
  let d = rgb.map((v) => Math.sqrt(clamp01(v)));
  const glow = smooth(t.gradeGlowStart, 1.02, luma(d)) * t.gradeGlow;
  const warm = [1.03, 1, 0.96];
  d = d.map((v, i) => clamp01(v + v * glow * (warm[i] ?? 1)));
  d = d.map((v) => v + (v * v * (3 - 2 * v) - v) * t.gradeContrast);
  const y = luma(d);
  d = d.map((v) => clamp01(y + (v - y) * t.gradeSaturation));
  return [(d[0] ?? 0) ** 2, (d[1] ?? 0) ** 2, (d[2] ?? 0) ** 2];
}

const BASE_TONE_PARS = ShaderChunk.tonemapping_pars_fragment;
const CUSTOM_STUB = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
let installedGrade = '';

const glslFloat = (v: number): string => (Number.isFinite(v) ? v : 0).toFixed(4);

/**
 * three の CustomToneMapping を「ACES Filmic → 色の仕上げ」にする。値はシェーダーを作るときに埋め込むので、
 * 変えたら作り直したシェーダーから効く（起動時に決める値）。three の式が変わって差し替えられないときは false
 */
export function installGrade(t: LookGrade): boolean {
  gradeUniform.value.set(t.gradeContrast, t.gradeSaturation, t.gradeGlow, t.gradeGlowStart);
  if (!BASE_TONE_PARS.includes(CUSTOM_STUB)) return false;
  const g = [t.gradeContrast, t.gradeSaturation, t.gradeGlow, t.gradeGlowStart]
    .map(glslFloat)
    .join(', ');
  if (g === installedGrade) return true;
  ShaderChunk.tonemapping_pars_fragment = BASE_TONE_PARS.replace(
    CUSTOM_STUB,
    `${GRADE_GLSL}
vec3 CustomToneMapping( vec3 color ) { return lookGrade( ACESFilmicToneMapping( color ), vec4( ${g} ) ); }`,
  );
  installedGrade = g;
  return true;
}

export function applyLook(
  renderer: LookTarget,
  light: Pick<LightTuning, 'exposure'> & LookGrade,
): void {
  // 差し替えられないとき（three の式が変わったとき）は、仕上げなしの ACES にする
  renderer.toneMapping = installGrade(light) ? CustomToneMapping : ACESFilmicToneMapping;
  renderer.toneMappingExposure = light.exposure;
  renderer.outputColorSpace = SRGBColorSpace;
}

/**
 * 太陽へ向かう単位ベクトル。elevation は高度（度）、azimuth はワールドの −z から +x の向きへの方位（度）
 */
export function sunDirection(
  elevation: number,
  azimuth: number,
): { x: number; y: number; z: number } {
  const e = (elevation * Math.PI) / 180;
  const a = (azimuth * Math.PI) / 180;
  return { x: Math.cos(e) * Math.sin(a), y: Math.sin(e), z: -Math.cos(e) * Math.cos(a) };
}

/**
 * three の ACESFilmicToneMapping と同じ式の GLSL（描画ターゲットに描いた後処理で使う。three はターゲットに
 * トーンマッピングを掛けないため）。uniform uExposure が露出。線形の色を受け取り、線形の色を返す。
 * lookTone は、画面へ直接描くときと同じ「ACES → 色の仕上げ」（uniform uGrade は gradeUniform）
 */
export const ACES_GLSL = /* glsl */ `
uniform float uExposure;
uniform vec4 uGrade;
${GRADE_GLSL}
vec3 lookRRTAndODTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 lookACES(vec3 color) {
  const mat3 inputMat = mat3(
    vec3(0.59719, 0.07600, 0.02840),
    vec3(0.35458, 0.90834, 0.13383),
    vec3(0.04823, 0.01566, 0.83777)
  );
  const mat3 outputMat = mat3(
    vec3(1.60475, -0.10208, -0.00327),
    vec3(-0.53108, 1.10813, -0.07276),
    vec3(-0.07367, -0.00605, 1.07602)
  );
  color *= uExposure / 0.6;
  color = inputMat * color;
  color = lookRRTAndODTFit(color);
  color = outputMat * color;
  return clamp(color, 0.0, 1.0);
}
vec3 lookTone(vec3 color) {
  return lookGrade(lookACES(color), uGrade);
}
`;
