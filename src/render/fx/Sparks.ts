import { BufferAttribute, BufferGeometry, Points, PointsMaterial } from 'three';

const MAX = 96;
const LIFE = 0.35;
const GRAVITY = 14;

/**
 * 道の端の火花（REQ-FEEL-13）。Points 1つ。
 * 明るい雪の上では加算合成だと白く飛んで見えないので、通常の合成で濃いめの色にする。
 * リングバッファで使い回し、毎フレームの生成はしない。
 */
export class Sparks {
  readonly object: Points;
  private readonly pos: Float32Array;
  private readonly vel = new Float32Array(MAX * 3);
  private readonly age = new Float32Array(MAX).fill(LIFE);
  private readonly floor = new Float32Array(MAX);
  private next = 0;
  private seed = 7;

  constructor() {
    this.pos = new Float32Array(MAX * 3).fill(-1000);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.pos, 3));
    this.object = new Points(
      geometry,
      new PointsMaterial({
        color: 0xff8a1f,
        size: 0.1,
        // 深度を書かない粒は、不透明のパスで描くと後から描く道に上書きされる。半透明のパスで描く
        transparent: true,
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
   * 火花を出す
   * @param origin ソリのその側の、地面上のワールド座標
   * @param heading 道の向き（011）。side は火花を出す側（-1 左 / 1 右）
   */
  burst(
    count: number,
    origin: { readonly x: number; readonly y: number; readonly z: number },
    heading: number,
    side: -1 | 1,
    speed: number,
  ): void {
    const rx = Math.cos(heading);
    const rz = Math.sin(heading);
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    for (let n = 0; n < Math.min(count, MAX); n++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const o = i * 3;
      // ソリの本体に隠れないよう、少し外側と後ろから出す
      const back = 0.4 + this.rand() * 0.8;
      this.pos[o] = origin.x - fx * back + rx * side * 0.15;
      this.pos[o + 1] = origin.y + 0.08;
      this.pos[o + 2] = origin.z - fz * back + rz * side * 0.15;
      this.floor[i] = origin.y;
      // 端の縁石に当たって道の内側と上へ跳ね返る（外側は塀や生け垣で隠れるため）。
      // 前へはソリより遅く進むので、後ろへ流れて見える
      const out = -side * (0.5 + this.rand() * 3.5);
      const forward = speed * (0.6 + this.rand() * 0.3);
      this.vel[o] = rx * out + fx * forward;
      this.vel[o + 1] = 1.5 + this.rand() * 4;
      this.vel[o + 2] = rz * out + fz * forward;
      this.age[i] = 0;
    }
  }

  update(dt: number): void {
    for (let i = 0; i < MAX; i++) {
      if ((this.age[i] as number) >= LIFE) continue;
      this.age[i] = (this.age[i] as number) + dt;
      const o = i * 3;
      this.vel[o + 1] = (this.vel[o + 1] as number) - GRAVITY * dt;
      this.pos[o] = (this.pos[o] as number) + (this.vel[o] as number) * dt;
      this.pos[o + 1] = (this.pos[o + 1] as number) + (this.vel[o + 1] as number) * dt;
      this.pos[o + 2] = (this.pos[o + 2] as number) + (this.vel[o + 2] as number) * dt;
      if ((this.pos[o + 1] as number) < (this.floor[i] as number)) {
        // 地面で一度だけ弱く跳ねる
        this.pos[o + 1] = this.floor[i] as number;
        this.vel[o + 1] = Math.abs(this.vel[o + 1] as number) * 0.3;
      }
      if ((this.age[i] as number) >= LIFE) {
        this.age[i] = LIFE;
        this.pos[o + 1] = -1000;
      }
    }
    (this.object.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.age.fill(LIFE);
    for (let i = 0; i < MAX; i++) this.pos[i * 3 + 1] = -1000;
    (this.object.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }
}
