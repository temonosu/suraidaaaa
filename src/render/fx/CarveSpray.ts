import { BufferAttribute, BufferGeometry, Points, PointsMaterial } from 'three';

const MAX = 240;
const LIFE = 0.5;
const GRAVITY = 11;

/**
 * 曲がるときの雪煙（REQ-SNOW-04）。Points 1つ。曲がる外側の滑走部の後ろから扇形に跳ね上げる。
 * リングバッファで使い回し、毎フレームの生成はしない。
 */
export class CarveSpray {
  readonly object: Points;
  private readonly pos: Float32Array;
  private readonly vel = new Float32Array(MAX * 3);
  private readonly age = new Float32Array(MAX).fill(LIFE);
  private readonly floor = new Float32Array(MAX);
  private next = 0;
  private carry = 0;
  private seed = 3;

  constructor() {
    this.pos = new Float32Array(MAX * 3).fill(-1000);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.pos, 3));
    this.object = new Points(
      geometry,
      new PointsMaterial({
        color: 0xeef4ff,
        size: 0.11,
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

  clear(): void {
    this.age.fill(LIFE);
    for (let i = 0; i < MAX; i++) this.pos[i * 3 + 1] = -1000;
    (this.object.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }

  /**
   * @param rate 0..1（intensity.carveRate）。perSecond は最大の量（粒/秒）
   * @param origin ソリの中心の後ろ寄りの、地面上のワールド座標
   * @param heading 道の向き（011）。vx は横速度、runnerOffset は滑走部の位置
   */
  update(
    dt: number,
    rate: number,
    perSecond: number,
    origin: { readonly x: number; readonly y: number; readonly z: number },
    heading: number,
    vx: number,
    speed: number,
    runnerOffset: number,
  ): void {
    const rx = Math.cos(heading);
    const rz = Math.sin(heading);
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    // 曲がる外側 = 横に動く向きの反対
    const out = vx > 0 ? -1 : 1;
    this.carry += rate * perSecond * dt;
    while (this.carry >= 1) {
      this.carry -= 1;
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const o = i * 3;
      const back = this.rand() * 0.5;
      const side = out * (runnerOffset + 0.1);
      this.pos[o] = origin.x + rx * side - fx * back;
      this.pos[o + 1] = origin.y + 0.05;
      this.pos[o + 2] = origin.z + rz * side - fz * back;
      this.floor[i] = origin.y;
      const lateral = out * (1.5 + this.rand() * 3.5);
      const forward = speed * (0.55 + this.rand() * 0.25);
      this.vel[o] = rx * lateral + fx * forward;
      this.vel[o + 1] = 2 + this.rand() * 3;
      this.vel[o + 2] = rz * lateral + fz * forward;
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
