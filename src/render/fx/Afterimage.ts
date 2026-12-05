import { Group, Mesh, MeshBasicMaterial, type Object3D } from 'three';
import type { VfxTuning } from '../../config/tuning.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';

/** 影（renderOrder = 1）の後に描く */
const GHOST_ORDER = 2;

interface GhostSlot {
  readonly root: Object3D;
  readonly material: MeshBasicMaterial;
  age: number;
  active: boolean;
}

/**
 * ニアミス（NICE!）時のソリの 3D 残像（REQ-FEEL-11）。
 * 起動時にソリのクローンをプールしておき、NICE! 発生中に一定間隔で軌跡へスタンプしてフェードアウトさせる。
 */
export class Afterimage {
  readonly object = new Group();
  private readonly slots: GhostSlot[] = [];
  private cursor = 0;
  private activeTime = 0;
  private spawnAccum = 0;
  private readonly t: VfxTuning;

  /** 調整値（間隔・寿命・不透明度・色）は vfx の afterimage*（006 design） */
  constructor(factory: ModelFactory, t: VfxTuning) {
    this.t = t;
    this.object.name = 'afterimage';
    // 寿命のあいだに置く数＋1体をプールする（リングバッファ。毎フレーム生成しない）
    const poolSize = Math.ceil(t.afterimageLife / Math.max(t.afterimageInterval, 1e-3)) + 1;
    for (let i = 0; i < poolSize; i++) {
      const material = new MeshBasicMaterial({
        color: t.afterimageColor,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const root = factory.create('player.sled');
      root.traverse((o) => {
        if (o instanceof Mesh) {
          o.material = material;
          o.renderOrder = GHOST_ORDER;
        }
      });
      root.visible = false;
      this.object.add(root);
      this.slots.push({ root, material, age: 0, active: false });
    }
  }

  /** 残像の発生を開始する（duration は実時間の長さ、s） */
  trigger(duration: number): void {
    this.activeTime = Math.max(this.activeTime, duration);
    // 最初の1体を次の update で即座に置く
    this.spawnAccum = this.t.afterimageInterval;
  }

  /** すべての残像を消す（リトライ時など） */
  clear(): void {
    this.activeTime = 0;
    this.spawnAccum = 0;
    for (const s of this.slots) {
      s.active = false;
      s.age = 0;
      s.root.visible = false;
      s.material.opacity = 0;
    }
  }

  /** 毎描画フレーム呼ぶ。source はプレイヤーソリ本体の Object3D、dt は実時間（s） */
  update(source: Object3D, dt: number): void {
    const { afterimageInterval: interval, afterimageLife: life } = this.t;
    // 既存の残像をフェードアウト
    for (const s of this.slots) {
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= life) {
        s.active = false;
        s.root.visible = false;
        s.material.opacity = 0;
      } else {
        const p = 1 - s.age / life;
        s.material.opacity = this.t.afterimageOpacity * p * p;
        s.root.scale.setScalar(0.92 + 0.08 * p);
      }
    }

    if (this.activeTime <= 0) return;
    this.activeTime = Math.max(this.activeTime - dt, 0);
    this.spawnAccum += dt;

    if (this.spawnAccum >= interval) {
      this.spawnAccum %= interval;
      const slot = this.slots[this.cursor] as GhostSlot;
      this.cursor = (this.cursor + 1) % this.slots.length;
      slot.root.position.copy(source.position);
      slot.root.quaternion.copy(source.quaternion);
      slot.root.scale.setScalar(1);
      slot.root.visible = true;
      slot.material.opacity = this.t.afterimageOpacity;
      slot.age = 0;
      slot.active = true;
    }
  }
}
