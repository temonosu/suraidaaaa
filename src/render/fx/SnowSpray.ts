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
  /** 粒を出したときの地面の高さ（坂でも地面で消すため） */
  private readonly floor = new Float32Array(MAX);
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
   * @param origin ソリの後端の、地面上のワールド座標
   * @param heading 道の向き（011）。vx は横速度
   */
  update(
    dt: number,
    rate: number,
    origin: { readonly x: number; readonly y: number; readonly z: number },
    heading: number,
    vx: number,
    speed: number,
  ): void {
    const rx = Math.cos(heading);
    const rz = Math.sin(heading);
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    this.carry += rate * MAX_RATE * dt;
    while (this.carry >= 1) {
      this.carry -= 1;
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const side = this.rand() < 0.5 ? -1 : 1;
      this.pos[i * 3] = origin.x + rx * side * 0.4;
      this.pos[i * 3 + 1] = origin.y + 0.05;
      this.pos[i * 3 + 2] = origin.z + rz * side * 0.4;
      this.floor[i] = origin.y;
      const lateral = side * (1 + this.rand() * 2.5) - vx * 0.3;
      // 地面に対しては前へ進むが、ソリより遅いので後ろへ流れて見える
      const forward = speed * (0.55 + this.rand() * 0.2);
      this.vel[i * 3] = rx * lateral + fx * forward;
      this.vel[i * 3 + 1] = 1.5 + this.rand() * 2.5;
      this.vel[i * 3 + 2] = rz * lateral + fz * forward;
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
      if (
        (this.pos[o + 1] as number) < (this.floor[i] as number) ||
        (this.age[i] as number) >= LIFE
      ) {
        this.age[i] = LIFE;
        this.pos[o + 1] = -1000;
      }
    }
    (this.object.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }
}
