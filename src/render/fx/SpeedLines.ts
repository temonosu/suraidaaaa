import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  LineBasicMaterial,
  LineSegments,
} from 'three';

const COUNT = 48;
/** カメラの前に置く距離（near より奥、ソリより手前） */
const DEPTH = 2;

/**
 * 集中線（REQ-FEEL-09）。カメラの子として、画面の外周から中心へ伸びる線分を描く。
 * LineSegments 1つ、加算合成。
 */
export class SpeedLines {
  readonly object: LineSegments;
  private readonly positions: Float32Array;
  private readonly angles: Float32Array;
  private readonly phases: Float32Array;
  private readonly material: LineBasicMaterial;

  constructor() {
    this.positions = new Float32Array(COUNT * 2 * 3);
    this.angles = new Float32Array(COUNT);
    this.phases = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      this.angles[i] = (i / COUNT) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.08;
      this.phases[i] = (Math.sin(i * 78.233) * 43758.5453) % 1;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.material = new LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    this.object = new LineSegments(geometry, this.material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
    this.object.position.z = -DEPTH;
  }

  /**
   * @param intensity 0..1
   * @param fovDeg 縦の視野角（線を画面の端に合わせる）
   * @param aspect 横 / 縦
   */
  update(intensity: number, t: number, fovDeg: number, aspect: number): void {
    this.object.visible = intensity > 0.01;
    if (!this.object.visible) return;
    this.material.opacity = intensity * 0.55;
    const halfH = Math.tan((fovDeg * Math.PI) / 360) * DEPTH;
    const halfW = halfH * aspect;
    const r = Math.hypot(halfW, halfH);
    for (let i = 0; i < COUNT; i++) {
      const a = this.angles[i] as number;
      const phase = ((((this.phases[i] as number) + t * 3.1) % 1) + 1) % 1;
      const outer = r * (1.05 - phase * 0.15);
      const len = r * (0.18 + intensity * 0.35) * (0.6 + 0.4 * Math.sin(i * 3.7 + t * 9));
      const inner = Math.max(outer - len, r * 0.35);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const o = i * 6;
      this.positions[o] = c * outer;
      this.positions[o + 1] = s * outer;
      this.positions[o + 2] = 0;
      this.positions[o + 3] = c * inner;
      this.positions[o + 4] = s * inner;
      this.positions[o + 5] = 0;
    }
    (this.object.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }
}
