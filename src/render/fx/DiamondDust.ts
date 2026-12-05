import {
  BufferAttribute,
  BufferGeometry,
  Points,
  ShaderMaterial,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import type { LightTuning } from '../../config/tuning.ts';
import { sunDirection } from '../scene/look.ts';

/**
 * 細氷のきらめき（012 REQ-SNOW-12。ADR 0008）。
 * カメラの前方の箱の中に、ワールドに止まった細かい氷の粒を漂わせ、時々きらっと光らせる。描画は1回
 */

/** 粒の箱の大きさ（m。ワールドの軸に沿う）と、カメラから箱の中心までの前方の距離 */
export const DUST_BOX: readonly [number, number, number] = [24, 10, 36];
const DUST_AHEAD = 14;
/** 粒の画面上の大きさの範囲（画素。端末の画素比を掛ける） */
const MIN_PX = 1.5;
const MAX_PX = 8;

/**
 * 位置 p を、中心 c・大きさ box の箱の中へ折り返す（純粋。シェーダーと同じ式）。
 * 箱の中の位置はそのまま
 */
export function wrapInBox(
  p: readonly [number, number, number],
  c: readonly [number, number, number],
  box: readonly [number, number, number],
): [number, number, number] {
  const w = (v: number, cv: number, b: number): number => {
    const d = v - cv + b / 2;
    return cv - b / 2 + (d - b * Math.floor(d / b));
  };
  return [w(p[0], c[0], box[0]), w(p[1], c[1], box[1]), w(p[2], c[2], box[2])];
}

const VERTEX = /* glsl */ `
uniform vec3 uCenter;
uniform vec3 uBox;
uniform float uTime;
uniform float uSize;
uniform float uPxPerUnit;
uniform float uPixelRatio;
uniform vec3 uSunDir;
varying float vAlpha;
varying float vGlint;

void main() {
  vec3 seed = position;
  // ゆっくり漂う（細氷は落ちるより、浮いてきらめく）
  vec3 drift = vec3(sin(uTime * 0.31 + seed.y * 20.0), -0.15 * uTime + sin(uTime * 0.23 + seed.x * 17.0), sin(uTime * 0.27 + seed.z * 13.0)) * 0.6;
  vec3 p = seed * uBox + drift;
  // 中心のまわりの箱へ折り返す（wrapInBox と同じ）
  vec3 d = p - uCenter + uBox * 0.5;
  vec3 world = uCenter - uBox * 0.5 + (d - uBox * floor(d / uBox));
  vec4 mv = viewMatrix * vec4(world, 1.0);
  float depth = -mv.z;
  // 箱の端と、カメラのすぐ近くで薄くする
  vec3 q = abs(world - uCenter) / uBox;
  float edge = 1.0 - smoothstep(0.38, 0.5, max(max(q.x, q.y), q.z));
  float near = smoothstep(2.0, 5.0, depth);
  // 粒ごとに時々光る。太陽の側ほどよく光る
  float rate = 2.0 + 3.0 * fract(seed.x * 7.13 + seed.z * 3.7);
  float twinkle = pow(max(sin(uTime * rate + seed.y * 40.0), 0.0), 24.0);
  vec3 view = normalize(world - cameraPosition);
  float sunward = 0.4 + 0.6 * pow(max(dot(view, uSunDir), 0.0), 2.0);
  vGlint = twinkle * sunward;
  vAlpha = (0.18 + 1.6 * vGlint) * edge * near;
  float px = uSize * uPxPerUnit / max(depth, 0.1) * (1.0 + 2.5 * vGlint);
  gl_PointSize = clamp(px, ${MIN_PX.toFixed(1)}, ${MAX_PX.toFixed(1)}) * uPixelRatio;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = /* glsl */ `
varying float vAlpha;
varying float vGlint;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float dot0 = 1.0 - smoothstep(0.2, 1.0, length(c));
  // 光ったときは細い十字のきらめき
  float cross = max(1.0 - smoothstep(0.0, 0.18, abs(c.x)), 1.0 - smoothstep(0.0, 0.18, abs(c.y))) * (1.0 - smoothstep(0.4, 1.0, length(c)));
  float a = clamp(vAlpha * max(dot0, cross * vGlint), 0.0, 1.0);
  gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * 1.4, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // 加算合成（乗算済みの色、下の景色を覆わない）
  gl_FragColor = vec4(gl_FragColor.rgb * gl_FragColor.a, 0.0);
}
`;

export class DiamondDust {
  readonly object: Points;
  private readonly uniforms = {
    uCenter: { value: new Vector3() },
    uBox: { value: new Vector3(...DUST_BOX) },
    uTime: { value: 0 },
    uSize: { value: 0.035 },
    uPxPerUnit: { value: 800 },
    uPixelRatio: { value: 1 },
    uSunDir: { value: new Vector3(0, 1, 0) },
  };
  private readonly forward = new Vector3();
  private count = -1;

  constructor(light: LightTuning) {
    this.object = new Points(
      new BufferGeometry(),
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        premultipliedAlpha: true,
      }),
    );
    this.object.frustumCulled = false;
    this.apply(light);
  }

  /** 粒の数・大きさ・太陽の向き（調整値） */
  apply(l: LightTuning): void {
    const u = this.uniforms;
    u.uSize.value = l.dustSize;
    const d = sunDirection(l.sunElevation, l.sunAzimuth);
    u.uSunDir.value.set(d.x, d.y, d.z);
    const n = Math.max(0, Math.round(l.dustCount));
    if (n === this.count) return;
    this.count = n;
    // 決まった並びの擬似乱数で、0..1 の種を置く
    const seeds = new Float32Array(n * 3);
    for (let i = 0; i < seeds.length; i++) {
      const v = Math.sin((i + 1) * 12.9898) * 43758.5453;
      seeds[i] = v - Math.floor(v);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(seeds, 3));
    this.object.geometry.dispose();
    this.object.geometry = g;
  }

  /**
   * 描画フレームごとに呼ぶ。heightPx は描画の縦の画素数（端末の画素比を掛ける前）、time は秒
   */
  update(camera: PerspectiveCamera, heightPx: number, pixelRatio: number, time: number): void {
    const u = this.uniforms;
    const f = camera.getWorldDirection(this.forward);
    u.uCenter.value.copy(camera.position).addScaledVector(f, DUST_AHEAD);
    u.uTime.value = time % 600;
    u.uPxPerUnit.value = heightPx / (2 * Math.tan((camera.fov * Math.PI) / 360));
    u.uPixelRatio.value = pixelRatio;
  }
}
