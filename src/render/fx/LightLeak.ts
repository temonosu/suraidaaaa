import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type PerspectiveCamera } from 'three';
import type { LightTuning } from '../../config/tuning.ts';
import { sunDirection } from '../scene/look.ts';

/**
 * 光のにじみと周辺減光（012 REQ-SNOW-13。ADR 0008）。
 * 画面全体の板1枚を、乗算済みの色の通常の合成で重ねる（下の色 × (1 − a) + 色）。
 * 描画ターゲットを使う後処理は足さない（NFR-SNOW-02）
 */

/**
 * 太陽が画面の前にある度合い 0..1（純粋）。facing はカメラの前方と太陽の向きの内積。
 * 真横（0）より後ろは 0、真正面（1）で 1
 */
export function sunFacing(facing: number): number {
  const t = Math.min(Math.max(facing / 0.6, 0), 1);
  return t * t * (3 - 2 * t);
}

const VERTEX = /* glsl */ `
varying vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uSun;
uniform float uAspect;
uniform float uLeak;
uniform float uVignette;
uniform vec3 uTint;
varying vec2 vNdc;
void main() {
  vec2 d = (vNdc - uSun.xy) * vec2(uAspect, 1.0);
  float r2 = dot(d, d);
  float glow = 0.6 * exp(-0.9 * r2) + 0.4 * exp(-1.6 * sqrt(r2));
  vec3 col = uTint * uLeak * uSun.z * glow;
  float a = uVignette * smoothstep(0.55, 1.45, length(vNdc * vec2(1.0, 0.8)));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb, a);
}
`;

export class LightLeak {
  readonly object: Mesh;
  private readonly uniforms = {
    uSun: { value: new Vector3() },
    uAspect: { value: 0.5 },
    uLeak: { value: 0.45 },
    uVignette: { value: 0.22 },
    uTint: { value: new Color() },
  };
  private readonly sunDir = new Vector3(0, 1, 0);
  private readonly forward = new Vector3();
  private readonly point = new Vector3();

  constructor(light: LightTuning) {
    this.object = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        premultipliedAlpha: true,
      }),
    );
    this.object.renderOrder = 1000;
    this.object.frustumCulled = false;
    this.apply(light);
  }

  apply(l: LightTuning): void {
    const u = this.uniforms;
    u.uLeak.value = l.leak;
    u.uVignette.value = l.vignette;
    u.uTint.value.setHex(l.sunTint);
    const d = sunDirection(l.sunElevation, l.sunAzimuth);
    this.sunDir.set(d.x, d.y, d.z);
  }

  /** 描画フレームごとに、太陽の画面上の位置を求める */
  update(camera: PerspectiveCamera): void {
    const u = this.uniforms;
    camera.updateMatrixWorld();
    const facing = sunFacing(camera.getWorldDirection(this.forward).dot(this.sunDir));
    u.uAspect.value = camera.aspect;
    if (facing <= 0) {
      u.uSun.value.set(0, 0, 0);
      return;
    }
    const p = this.point.copy(camera.position).addScaledVector(this.sunDir, 100).project(camera);
    u.uSun.value.set(p.x, p.y, facing);
  }
}
