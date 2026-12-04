import { BufferAttribute, BufferGeometry, Points, PointsMaterial } from 'three';

const MAX = 160;
/** 1秒あたりに出す最大の粒の数 */
const MAX_RATE = 220;
const LIFE = 0.4;
const GRAVITY = 9;

/**
 * 雪しぶき（REQ-FEEL-09）。Points 1つ。ソリの後方から速度に応じて放出し、地面で消える。
 * リングバッファで使い回し、毎フレームの生成はしない。
 */
export class SnowSpray {
  readonly object: Points;
  private readonly pos: Float32Array;
  private readonly vel = new Float32Array(MAX * 3);
  private readonly age = new Float32Array(MAX).fill(LIFE);
  private next = 0;
  private carry = 0;
  private seed = 1;

  constructor() {
    this.pos = new Float32Array(MAX * 3).fill(-1000);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.pos, 3));
    this.object = new Points(
      geometry,
      new PointsMaterial({
        color: 0xffffff,
        size: 0.07,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    this.object.frustumCulled = false;
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /**
   * @param rate 0..1（intensity.sprayRate）
   * @param x ソリの横位置、z ソリのワールド z、vx 横速度
   */
  update(dt: number, rate: number, x: number, z: number, vx: number, speed: number): void {
    this.carry += rate * MAX_RATE * dt;
    while (this.carry >= 1) {
      this.carry -= 1;
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const side = this.rand() < 0.5 ? -1 : 1;
      this.pos[i * 3] = x + side * 0.4;
      this.pos[i * 3 + 1] = 0.05;
      this.pos[i * 3 + 2] = z + 0.8;
      this.vel[i * 3] = side * (1 + this.rand() * 2.5) - vx * 0.3;
      this.vel[i * 3 + 1] = 1.5 + this.rand() * 2.5;
      // 地面に対しては、ソリより遅く後ろへ流れる
      this.vel[i * 3 + 2] = -speed * (0.55 + this.rand() * 0.2);
      this.age[i] = 0;
    }
    for (let i = 0; i < MAX; i++) {
      if ((this.age[i] as number) >= LIFE) continue;
      this.age[i] = (this.age[i] as number) + dt;
      const o = i * 3;
      this.vel[o + 1] = (this.vel[o + 1] as number) - GRAVITY * dt;
      this.pos[o] = (this.pos[o] as number) + (this.vel[o] as number) * dt;
      this.pos[o + 1] = (this.pos[o + 1] as number) + (this.vel[o + 1] as number) * dt;
      this.pos[o + 2] = (this.pos[o + 2] as number) + (this.vel[o + 2] as number) * dt;
      if ((this.pos[o + 1] as number) < 0 || (this.age[i] as number) >= LIFE) {
        this.age[i] = LIFE;
        this.pos[o + 1] = -1000;
      }
    }
    (this.object.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }
}
