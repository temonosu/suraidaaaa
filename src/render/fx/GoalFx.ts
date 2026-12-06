import { BufferAttribute, BufferGeometry, Points, PointsMaterial } from 'three';

/** ゴール紙吹雪の最大粒数（リングバッファ・毎フレーム生成なし） */
const MAX_CONFETTI = 180;
const GRAVITY = 5.5;

export type GoalFxMood = 'win' | 'good' | 'defeat';

/** 順位ごとの紙吹雪カラーパレット（RGB 0..1） */
const PALETTES: Readonly<Record<GoalFxMood, readonly [number, number, number][]>> = {
  win: [
    [1.0, 0.84, 0.22], // ゴールド
    [0.24, 0.91, 1.0], // シアン
    [1.0, 0.37, 0.66], // ピンク
    [1.0, 1.0, 1.0], // 白
  ],
  good: [
    [0.24, 0.91, 1.0], // シアン
    [0.48, 0.94, 0.34], // ライム
    [1.0, 1.0, 1.0], // 白
  ],
  defeat: [
    [0.66, 0.73, 0.84], // 淡いブルーグレー
    [0.85, 0.9, 0.96], // 白銀
  ],
};

/**
 * ゴール時の背景演出：順位に応じた紙吹雪パーティクル（007 REQ-FLOW-04）。
 * Points 1 つ・リングバッファで毎フレームの生成はゼロ。
 */
export class GoalFx {
  readonly object: Points;
  private readonly pos = new Float32Array(MAX_CONFETTI * 3);
  private readonly col = new Float32Array(MAX_CONFETTI * 3);
  private readonly vel = new Float32Array(MAX_CONFETTI * 3);
  private readonly life = new Float32Array(MAX_CONFETTI);
  private readonly maxLife = new Float32Array(MAX_CONFETTI);
  private readonly phase = new Float32Array(MAX_CONFETTI);
  private readonly posAttr: BufferAttribute;
  private readonly colAttr: BufferAttribute;
  private cursor = 0;
  private clock = 0;
  private active = false;
  private mood: GoalFxMood = 'good';
  private showerTimer = 0;
  private showerAccum = 0;

  constructor() {
    this.posAttr = new BufferAttribute(this.pos, 3);
    this.colAttr = new BufferAttribute(this.col, 3);
    const geom = new BufferGeometry();
    geom.setAttribute('position', this.posAttr);
    geom.setAttribute('color', this.colAttr);
    const mat = new PointsMaterial({
      size: 0.24,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    this.object = new Points(geom, mat);
    this.object.name = 'goal-confetti';
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  /** ゴール瞬間に順位に応じた紙吹雪を噴き上げる */
  trigger(
    mood: GoalFxMood,
    origin: { readonly x: number; readonly y: number; readonly z: number },
    heading: number,
  ): void {
    this.mood = mood;
    this.active = true;
    this.object.visible = true;
    const burstCount = mood === 'win' ? 140 : mood === 'good' ? 95 : 22;
    this.showerTimer = mood === 'win' ? 8.0 : mood === 'good' ? 4.0 : 0;
    this.showerAccum = 0;
    for (let i = 0; i < burstCount; i++) {
      this.spawnOne(origin, heading, mood, true);
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  clear(): void {
    this.active = false;
    this.showerTimer = 0;
    this.showerAccum = 0;
    this.life.fill(0);
    this.pos.fill(-1e5);
    this.posAttr.needsUpdate = true;
    this.object.visible = false;
  }

  /** アクティブな粒の数（テスト用） */
  activeCount(): number {
    let n = 0;
    for (let i = 0; i < MAX_CONFETTI; i++) if (this.life[i]! > 0) n += 1;
    return n;
  }

  update(
    dt: number,
    origin: { readonly x: number; readonly y: number; readonly z: number },
    heading: number,
  ): void {
    if (!this.active || dt <= 0) return;
    this.clock += dt;

    // 1〜3位はゴール後も上空から継続的に紙吹雪が舞い落ちる
    if (this.showerTimer > 0) {
      this.showerTimer = Math.max(this.showerTimer - dt, 0);
      const rate = this.mood === 'win' ? 28 : 14;
      this.showerAccum += dt * rate;
      const toSpawn = Math.floor(this.showerAccum);
      this.showerAccum -= toSpawn;
      for (let i = 0; i < toSpawn; i++) this.spawnOne(origin, heading, this.mood, false);
    }

    let alive = 0;
    const drag = Math.exp(-1.4 * dt);
    for (let i = 0; i < MAX_CONFETTI; i++) {
      const left = this.life[i]!;
      if (left <= 0) continue;
      const next = left - dt;
      this.life[i] = next;
      const p3 = i * 3;
      if (next <= 0) {
        this.pos[p3 + 1] = -1e5;
        continue;
      }
      alive += 1;
      this.vel[p3] = this.vel[p3]! * drag;
      this.vel[p3 + 1] = Math.max(this.vel[p3 + 1]! - GRAVITY * dt, -2.4);
      this.vel[p3 + 2] = this.vel[p3 + 2]! * drag;
      const flutter = Math.sin(this.clock * 5.5 + this.phase[i]!) * 0.9 * dt;
      this.pos[p3] = this.pos[p3]! + this.vel[p3]! * dt + flutter;
      this.pos[p3 + 1] = this.pos[p3 + 1]! + this.vel[p3 + 1]! * dt;
      this.pos[p3 + 2] = this.pos[p3 + 2]! + this.vel[p3 + 2]! * dt + flutter * 0.5;
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    if (alive === 0 && this.showerTimer <= 0) {
      this.active = false;
      this.object.visible = false;
    }
  }

  private spawnOne(
    origin: { readonly x: number; readonly y: number; readonly z: number },
    heading: number,
    mood: GoalFxMood,
    burst: boolean,
  ): void {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_CONFETTI;
    const p3 = idx * 3;

    // 疑似乱数（インデックスと時刻から軽量生成）
    const h1 = Math.sin(idx * 12.9898 + this.clock * 78.233) * 43758.5453;
    const r1 = h1 - Math.floor(h1);
    const h2 = Math.sin(idx * 93.989 + this.clock * 67.345 + 1.7) * 24634.6345;
    const r2 = h2 - Math.floor(h2);
    const h3 = Math.sin(idx * 45.164 + this.clock * 31.415 + 3.1) * 19531.1234;
    const r3 = h3 - Math.floor(h3);

    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const spreadX = (r1 - 0.5) * (burst ? 7.0 : 8.5);
    const spreadFwd = burst ? (r2 - 0.25) * 6.0 : (r2 - 0.3) * 8.0;
    const startY = burst ? 0.6 + r3 * 1.8 : 4.2 + r3 * 2.5;

    this.pos[p3] = origin.x + spreadX * cos + spreadFwd * sin;
    this.pos[p3 + 1] = origin.y + startY;
    this.pos[p3 + 2] = origin.z + spreadX * sin - spreadFwd * cos;

    const upSpeed = burst
      ? mood === 'win'
        ? 5.5 + r3 * 5.0
        : mood === 'good'
          ? 4.0 + r3 * 3.5
          : 1.8 + r3 * 1.5
      : -0.4;
    const sideV = (r1 - 0.5) * (burst ? 5.5 : 1.6);
    const fwdV = (r2 - 0.5) * (burst ? 4.5 : 1.4);
    this.vel[p3] = sideV * cos + fwdV * sin;
    this.vel[p3 + 1] = upSpeed;
    this.vel[p3 + 2] = sideV * sin - fwdV * cos;

    const pal = PALETTES[mood];
    const c = pal[idx % pal.length]!;
    this.col[p3] = c[0];
    this.col[p3 + 1] = c[1];
    this.col[p3 + 2] = c[2];

    const dur = 2.0 + r2 * 1.8;
    this.life[idx] = dur;
    this.maxLife[idx] = dur;
    this.phase[idx] = r3 * Math.PI * 2;
  }
}
