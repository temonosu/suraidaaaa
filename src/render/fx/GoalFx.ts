import { BufferAttribute, BufferGeometry, Points, PointsMaterial } from 'three';
import type { GoalTuning } from '../../config/tuning.ts';
import type { GoalMood } from '../game/riderPose.ts';

interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** 0..1 の疑似乱数（インデックスと時刻から軽量に作る。見た目だけなので sim の再現性とは関係ない） */
const hash = (a: number, b: number, c: number): number => {
  const h = Math.sin(a + b + c) * 43758.5453;
  return h - Math.floor(h);
};

/**
 * ゴール時の背景演出：順位に応じた紙吹雪パーティクル（007 REQ-FLOW-04）。
 * Points 1 つ・リングバッファで毎フレームの生成はゼロ。
 */
export class GoalFx {
  readonly object: Points;
  private readonly max: number;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly phase: Float32Array;
  private readonly posAttr: BufferAttribute;
  private readonly colAttr: BufferAttribute;
  private cursor = 0;
  private clock = 0;
  private active = false;
  private mood: GoalMood = 'good';
  private showerTimer = 0;
  private showerAccum = 0;

  private readonly t: GoalTuning;

  constructor(t: GoalTuning) {
    this.t = t;
    const n = t.confetti.max;
    this.max = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.phase = new Float32Array(n);
    this.posAttr = new BufferAttribute(this.pos, 3);
    this.colAttr = new BufferAttribute(this.col, 3);
    const geom = new BufferGeometry();
    geom.setAttribute('position', this.posAttr);
    geom.setAttribute('color', this.colAttr);
    const mat = new PointsMaterial({
      size: t.confetti.size,
      vertexColors: true,
      transparent: true,
      opacity: t.confetti.opacity,
      depthWrite: false,
    });
    this.object = new Points(geom, mat);
    this.object.name = 'goal-confetti';
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  /** ゴール瞬間に順位に応じた紙吹雪を噴き上げる */
  trigger(mood: GoalMood, origin: Point3, heading: number): void {
    const m = this.t[mood];
    this.mood = mood;
    this.active = true;
    this.object.visible = true;
    this.showerTimer = m.showerTime;
    this.showerAccum = 0;
    for (let i = 0; i < m.burst; i++) this.spawnOne(origin, heading, true);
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
    for (let i = 0; i < this.max; i++) if ((this.life[i] ?? 0) > 0) n += 1;
    return n;
  }

  update(dt: number, origin: Point3, heading: number): void {
    if (!this.active || dt <= 0) return;
    const c = this.t.confetti;
    this.clock += dt;

    // ゴール後も上空から紙吹雪が舞い落ちる（順位ごとの時間だけ）
    if (this.showerTimer > 0) {
      this.showerTimer = Math.max(this.showerTimer - dt, 0);
      this.showerAccum += dt * this.t[this.mood].showerRate;
      const toSpawn = Math.floor(this.showerAccum);
      this.showerAccum -= toSpawn;
      for (let i = 0; i < toSpawn; i++) this.spawnOne(origin, heading, false);
    }

    let alive = 0;
    const drag = Math.exp(-c.drag * dt);
    const p = this.pos;
    const v = this.vel;
    for (let i = 0; i < this.max; i++) {
      const left = this.life[i] ?? 0;
      if (left <= 0) continue;
      const next = left - dt;
      this.life[i] = next;
      const p3 = i * 3;
      if (next <= 0) {
        p[p3 + 1] = -1e5;
        continue;
      }
      alive += 1;
      const vx = (v[p3] ?? 0) * drag;
      const vy = Math.max((v[p3 + 1] ?? 0) - c.gravity * dt, -c.maxFall);
      const vz = (v[p3 + 2] ?? 0) * drag;
      v[p3] = vx;
      v[p3 + 1] = vy;
      v[p3 + 2] = vz;
      const flutter =
        Math.sin(this.clock * c.flutterSpeed + (this.phase[i] ?? 0)) * c.flutterAmp * dt;
      p[p3] = (p[p3] ?? 0) + vx * dt + flutter;
      p[p3 + 1] = (p[p3 + 1] ?? 0) + vy * dt;
      p[p3 + 2] = (p[p3 + 2] ?? 0) + vz * dt + flutter * 0.5;
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    if (alive === 0 && this.showerTimer <= 0) {
      this.active = false;
      this.object.visible = false;
    }
  }

  private spawnOne(origin: Point3, heading: number, burst: boolean): void {
    const c = this.t.confetti;
    const m = this.t[this.mood];
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const p3 = idx * 3;
    const r1 = hash(idx * 12.9898, this.clock * 78.233, 0);
    const r2 = hash(idx * 93.989, this.clock * 67.345, 1.7);
    const r3 = hash(idx * 45.164, this.clock * 31.415, 3.1);

    const [width, depth, center, low, tall] = burst ? c.burstArea : c.showerArea;
    const [sideSpread, fwdSpread] = burst ? c.burstSpread : c.showerSpread;
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const side = (r1 - 0.5) * width;
    const fwd = (r2 - 0.5) * depth + center;
    this.pos[p3] = origin.x + side * cos + fwd * sin;
    this.pos[p3 + 1] = origin.y + low + r3 * tall;
    this.pos[p3 + 2] = origin.z + side * sin - fwd * cos;

    const sideV = (r1 - 0.5) * sideSpread;
    const fwdV = (r2 - 0.5) * fwdSpread;
    this.vel[p3] = sideV * cos + fwdV * sin;
    this.vel[p3 + 1] = burst ? m.burstUp[0] + r3 * m.burstUp[1] : -c.showerFall;
    this.vel[p3 + 2] = sideV * sin - fwdV * cos;

    const color = m.colors[idx % m.colors.length] ?? [1, 1, 1];
    this.col[p3] = color[0];
    this.col[p3 + 1] = color[1];
    this.col[p3 + 2] = color[2];

    this.life[idx] = c.life[0] + r2 * c.life[1];
    this.phase[idx] = r3 * Math.PI * 2;
  }
}
