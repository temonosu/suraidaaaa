import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { LightTuning } from '../../config/tuning.ts';
import { sunDirection } from './look.ts';

/**
 * 晴れた雪山の朝の空と遠くの雪山（012 REQ-SNOW-10。ADR 0008）。
 * どちらも無限に遠い物として、毎フレームカメラの位置に置く。
 */

const SKY_RADIUS = 140;

/** 稜線の列（奥・前）。半径と高さの範囲（m） */
export const MOUNTAIN_LAYERS: readonly {
  readonly radius: number;
  readonly minHeight: number;
  readonly maxHeight: number;
}[] = [
  { radius: 135, minHeight: 12, maxHeight: 30 },
  { radius: 112, minHeight: 6, maxHeight: 18 },
];
/** 1列の稜線の点の数 */
export const MOUNTAIN_POINTS = 96;
/** 裾の高さ（m。カメラの高さから。地平線より下に隠す） */
const FOOT_Y = -8;

export interface MountainRing {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly layer: Float32Array;
  /** 裾 0〜稜線 1 */
  readonly height: Float32Array;
  /** 列ごとの稜線の高さ（テスト用。MOUNTAIN_POINTS + 1 個で、最後は最初と同じ） */
  readonly ridges: readonly (readonly number[])[];
}

/** 決まった並びの擬似乱数 0..1 */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 方位 a（rad）での稜線の高さ。ぐるりと閉じる（a と a + 2π で同じ） */
function ridgeHeight(
  a: number,
  peaks: readonly { at: number; width: number; height: number }[],
  min: number,
  max: number,
  wobble: number,
): number {
  let h = 0;
  for (const p of peaks) {
    // 円周上の角度の差（−π..π）
    const d = Math.atan2(Math.sin(a - p.at), Math.cos(a - p.at));
    h = Math.max(h, p.height * Math.max(0, 1 - Math.abs(d) / p.width));
  }
  const ripple = 0.08 * Math.sin(a * 7 + wobble) + 0.05 * Math.sin(a * 13 + wobble * 2.3);
  return min + (max - min) * Math.min(1, Math.max(0, h + ripple));
}

/**
 * 遠くの雪山の三角形（純粋）。奥の列を先に並べる。頂点は共有せず、面の法線を持つ
 */
export function buildMountainRing(seed: number): MountainRing {
  const r = rng(seed);
  const pos: number[] = [];
  const nor: number[] = [];
  const lay: number[] = [];
  const hgt: number[] = [];
  const ridges: number[][] = [];
  const ab = new Vector3();
  const ac = new Vector3();
  const tri = (
    p: Vector3,
    q: Vector3,
    w: Vector3,
    hp: number,
    hq: number,
    hw: number,
    l: number,
  ) => {
    ab.subVectors(q, p);
    ac.subVectors(w, p);
    const n = ab.cross(ac).normalize();
    // カメラ（原点）の側を表にする
    if (n.dot(p) > 0) {
      n.negate();
      [q, w] = [w, q];
      [hq, hw] = [hw, hq];
    }
    for (const [v, h] of [
      [p, hp],
      [q, hq],
      [w, hw],
    ] as const) {
      pos.push(v.x, v.y, v.z);
      nor.push(n.x, n.y, n.z);
      lay.push(l);
      hgt.push(h);
    }
  };
  MOUNTAIN_LAYERS.forEach((layer, l) => {
    const peaks = Array.from({ length: 9 + Math.floor(r() * 4) }, () => ({
      at: r() * Math.PI * 2,
      width: 0.18 + r() * 0.35,
      height: 0.45 + r() * 0.55,
    }));
    const wobble = r() * 10;
    const ridge: number[] = [];
    const rows: Vector3[][] = [];
    for (let i = 0; i <= MOUNTAIN_POINTS; i++) {
      const k = i % MOUNTAIN_POINTS;
      const ang = (k / MOUNTAIN_POINTS) * Math.PI * 2;
      const H = ridgeHeight(ang, peaks, layer.minHeight, layer.maxHeight, wobble);
      ridge.push(H);
      // 肩は、方位を少しずらして面を不ぞろいにする（閉じるよう、添字から決める）
      const jitter = (Math.sin(k * 12.9898 + seed) * 0.5 + 0.5) * 0.5 - 0.25;
      const shoulderAng = ang + (jitter * Math.PI * 2) / MOUNTAIN_POINTS;
      const R = layer.radius;
      const at = (rad: number, angle: number, y: number): Vector3 =>
        new Vector3(Math.sin(angle) * rad, y, -Math.cos(angle) * rad);
      rows.push([at(R, ang, H), at(R * 0.92, shoulderAng, H * 0.35), at(R * 0.84, ang, FOOT_Y)]);
    }
    ridges.push(ridge);
    const shoulderH = (H: number): number => (H * 0.35 - FOOT_Y) / (H - FOOT_Y);
    for (let i = 0; i < MOUNTAIN_POINTS; i++) {
      const [r0, s0, f0] = rows[i] as [Vector3, Vector3, Vector3];
      const [r1, s1, f1] = rows[i + 1] as [Vector3, Vector3, Vector3];
      const h0 = shoulderH(ridge[i] as number);
      const h1 = shoulderH(ridge[i + 1] as number);
      // 稜線〜肩、肩〜裾の2段
      tri(r0, r1, s0, 1, 1, h0, l);
      tri(s0, r1, s1, h0, 1, h1, l);
      tri(s0, s1, f0, h0, h1, 0, l);
      tri(f0, s1, f1, 0, h1, 0, l);
    }
  });
  return {
    position: new Float32Array(pos),
    normal: new Float32Array(nor),
    layer: new Float32Array(lay),
    height: new Float32Array(hgt),
    ridges,
  };
}

const COLOR_OUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunTint;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  float up = smoothstep(0.0, 0.55, h);
  vec3 col = mix(uHorizon, uZenith, pow(up, 0.8));
  float s = max(dot(d, uSunDir), 0.0);
  col = mix(col, uSunTint, pow(s, 3.0) * (1.0 - 0.7 * up) * 0.65 * smoothstep(0.0, 0.08, h));
  col += uSunTint * pow(s, 24.0) * 0.6 * smoothstep(-0.02, 0.05, h);
  col += uSunColor * smoothstep(0.9993, 0.9997, s) * 6.0;
  col = mix(uHorizon, col, smoothstep(-0.03, 0.02, h));
  gl_FragColor = vec4(col, 1.0);
  ${COLOR_OUT}
}
`;

const MOUNTAIN_VERTEX = /* glsl */ `
attribute float aLayer;
attribute float aHeight;
varying vec3 vNormal;
varying float vLayer;
varying float vHeight;
void main() {
  vNormal = normal;
  vLayer = aLayer;
  vHeight = aHeight;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MOUNTAIN_FRAGMENT = /* glsl */ `
uniform vec3 uSnow;
uniform vec3 uSkyLight;
uniform vec3 uSunColor;
uniform vec3 uHorizon;
uniform vec3 uSunTint;
uniform vec3 uSunDir;
varying vec3 vNormal;
varying float vLayer;
varying float vHeight;
void main() {
  vec3 n = normalize(vNormal);
  float lit = max(dot(n, uSunDir), 0.0);
  // 朝日の当たる斜面は杏色を帯びる
  vec3 sun = mix(uSunColor, uSunTint, 0.35);
  vec3 c = uSnow * (uSkyLight * 0.6 + sun * pow(lit, 0.8) * 1.1);
  // 稜線に近いほど雪が白く明るい
  c *= mix(0.8, 1.15, smoothstep(0.5, 1.0, vHeight));
  // 麓は林で暗く青い
  c = mix(c * vec3(0.62, 0.7, 0.82), c, smoothstep(0.2, 0.55, vHeight));
  // 空気遠近：奥の列ほど、裾ほど霞の色に溶ける
  float haze = max(vLayer < 0.5 ? 0.3 : 0.12, 1.0 - smoothstep(0.0, 0.25, vHeight));
  c = mix(c, uHorizon, haze);
  gl_FragColor = vec4(c, 1.0);
  ${COLOR_OUT}
}
`;

/** 空と雪山の色と太陽の向きを、調整値から uniform に入れる */
function setColors(
  u: Record<string, { value: unknown }>,
  l: LightTuning,
  keys: Record<string, keyof LightTuning>,
): void {
  for (const [name, key] of Object.entries(keys)) {
    (u[name]?.value as Color).setHex(l[key]);
  }
  const d = sunDirection(l.sunElevation, l.sunAzimuth);
  (u['uSunDir']?.value as Vector3).set(d.x, d.y, d.z);
}

/** 空のドーム（REQ-SNOW-10） */
export class SkyDome {
  readonly object: Mesh;
  private readonly uniforms = {
    uZenith: { value: new Color() },
    uHorizon: { value: new Color() },
    uSunTint: { value: new Color() },
    uSunColor: { value: new Color() },
    uSunDir: { value: new Vector3(0, 1, 0) },
  };

  constructor() {
    this.object = new Mesh(
      new SphereGeometry(SKY_RADIUS, 32, 16),
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        side: BackSide,
        depthWrite: false,
      }),
    );
    this.object.renderOrder = -2;
    this.object.frustumCulled = false;
  }

  apply(l: LightTuning): void {
    setColors(this.uniforms, l, {
      uZenith: 'skyZenith',
      uHorizon: 'skyHorizon',
      uSunTint: 'sunTint',
      uSunColor: 'sunColor',
    });
  }

  /** カメラの位置に置く */
  follow(camera: { readonly position: Vector3 }): void {
    this.object.position.copy(camera.position);
  }
}

/** 遠くの雪山（REQ-SNOW-10） */
export class DistantMountains {
  readonly object: Mesh;
  private readonly uniforms = {
    uSnow: { value: new Color() },
    uSkyLight: { value: new Color() },
    uSunColor: { value: new Color() },
    uHorizon: { value: new Color() },
    uSunTint: { value: new Color() },
    uSunDir: { value: new Vector3(0, 1, 0) },
  };

  constructor(seed = 7) {
    const ring = buildMountainRing(seed);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(ring.position, 3));
    g.setAttribute('normal', new BufferAttribute(ring.normal, 3));
    g.setAttribute('aLayer', new BufferAttribute(ring.layer, 1));
    g.setAttribute('aHeight', new BufferAttribute(ring.height, 1));
    this.object = new Mesh(
      g,
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: MOUNTAIN_VERTEX,
        fragmentShader: MOUNTAIN_FRAGMENT,
        depthWrite: false,
      }),
    );
    this.object.renderOrder = -1;
    this.object.frustumCulled = false;
  }

  apply(l: LightTuning): void {
    setColors(this.uniforms, l, {
      uSnow: 'mountainSnow',
      uSkyLight: 'skyLight',
      uSunColor: 'sunColor',
      uHorizon: 'skyHorizon',
      uSunTint: 'sunTint',
    });
  }

  follow(camera: { readonly position: Vector3 }): void {
    this.object.position.copy(camera.position);
  }
}
