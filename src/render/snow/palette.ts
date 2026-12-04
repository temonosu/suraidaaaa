/**
 * 雪の配色（REQ-SNOW-07。012 design「雪の配色と質感」、ADR 0005）。
 * パレット上の位置 tone（0 が明るいクリーム、1 が紺）から色を決める。three に依存しない純粋な関数と、
 * 同じ式の GLSL。補間は sRGB の値のまま直線で行う（CSS のグラデーションと同じ）。
 */

export type Rgb = readonly [number, number, number];

const clamp01 = (x: number): number => Math.min(Math.max(x, 0), 1);

const smoothstep = (a: number, b: number, x: number): number => {
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};

/** 0xRRGGBB → sRGB の値（0..1） */
export function hexToRgb(hex: number): Rgb {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

/** パレット（等間隔の色）の t（0..1）の位置の色。sRGB の値のまま直線で補間する */
export function paletteAt(t: number, palette: readonly number[]): Rgb {
  const n = palette.length;
  if (n === 0) return [0, 0, 0];
  const f = clamp01(t) * (n - 1);
  const i = Math.min(Math.floor(f), n - 2);
  const k = n === 1 ? 0 : f - i;
  const a = hexToRgb(palette[Math.max(i, 0)] as number);
  const b = hexToRgb(palette[Math.min(i + 1, n - 1)] as number);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/**
 * 明るさの帯（トゥーン）。band ごとの段にし、段の境目（小数部 0.5）を soft の幅でなだらかにつなぐ。
 * strength で元の t と混ぜる
 */
export function bandTone(t: number, band: number, soft: number, strength: number): number {
  if (band <= 0) return t;
  const q = t / band;
  const i = Math.floor(q);
  const s = Math.max(soft, 1e-3) / 2;
  const stepped = (i + smoothstep(0.5 - s, 0.5 + s, q - i)) * band;
  return t + (stepped - t) * strength;
}

/** 光と凹みから、パレット上の位置を求める（0..1） */
export function snowTone(
  base: number,
  lit: number,
  cavity: number,
  t: { readonly shadeRange: number; readonly cavityTone: number },
): number {
  return clamp01(base + (1 - clamp01(lit)) * t.shadeRange + clamp01(cavity) * t.cavityTone);
}

/** 上の関数と同じ式の GLSL。uniform：uPalette[5]（sRGB の値）、uBand、uBandSoft、uBandStrength、uShadeRange、uCavityTone */
export const PALETTE_GLSL = /* glsl */ `
uniform vec3 uPalette[5];
uniform float uBand;
uniform float uBandSoft;
uniform float uBandStrength;
uniform float uShadeRange;
uniform float uCavityTone;

vec3 snowPaletteAt(float t) {
  float f = clamp(t, 0.0, 1.0) * 4.0;
  int i = int(min(floor(f), 3.0));
  float k = f - float(i);
  vec3 a = uPalette[0];
  vec3 b = uPalette[1];
  if (i == 1) { a = uPalette[1]; b = uPalette[2]; }
  else if (i == 2) { a = uPalette[2]; b = uPalette[3]; }
  else if (i == 3) { a = uPalette[3]; b = uPalette[4]; }
  return mix(a, b, k);
}
float snowBandTone(float t) {
  if (uBand <= 0.0) return t;
  float q = t / uBand;
  float i = floor(q);
  float s = max(uBandSoft, 0.001) * 0.5;
  float stepped = (i + smoothstep(0.5 - s, 0.5 + s, q - i)) * uBand;
  return mix(t, stepped, uBandStrength);
}
float snowToneOf(float base, float lit, float cavity) {
  return clamp(base + (1.0 - clamp(lit, 0.0, 1.0)) * uShadeRange + clamp(cavity, 0.0, 1.0) * uCavityTone, 0.0, 1.0);
}
// sRGB の値 → 線形（出力の前に直す）
vec3 snowSrgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}
// 帯の境目の淡い線の強さ（0..1）。画面上で帯が細かい所では消す
float snowContour(float t) {
  if (uBand <= 0.0) return 0.0;
  float q = t / uBand;
  float fw = fwidth(q);
  float d = abs(fract(q) - 0.5);
  float line = 1.0 - smoothstep(0.0, fw * 1.5, d);
  return line * (1.0 - smoothstep(0.15, 0.35, fw));
}
`;
