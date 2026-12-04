import { ACESFilmicToneMapping, SRGBColorSpace, type ToneMapping } from 'three';
import type { LightTuning } from '../../config/tuning.ts';

/**
 * 描画全体の色と光（REQ-SNOW-08。012 design「色と光」、ADR 0006）。
 * 雪が白飛びしないよう ACES Filmic のトーンマッピングを掛け、露出を抑えめにする。
 */

/** applyLook が触るレンダラーの部分（テストでは普通のオブジェクトを渡せる） */
export interface LookTarget {
  toneMapping: ToneMapping;
  toneMappingExposure: number;
  outputColorSpace: string;
}

export function applyLook(renderer: LookTarget, light: Pick<LightTuning, 'exposure'>): void {
  renderer.toneMapping = ACESFilmicToneMapping;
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
 * トーンマッピングを掛けないため）。uniform uExposure が露出。線形の色を受け取り、線形の色を返す
 */
export const ACES_GLSL = /* glsl */ `
uniform float uExposure;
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
`;
