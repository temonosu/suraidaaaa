import { Euler, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { AssetId } from '../../config/assets.ts';
import type { Tuning } from '../../config/tuning.ts';
import type { GameEvent } from '../../sim/game/events.ts';
import { headingAt, type CoursePath } from '../../sim/stage/course.ts';
import type { Entity } from '../../sim/stage/entity.ts';
import type { InstancedModel, ModelFactory } from '../models/ModelFactory.ts';
import type { RoadReliefSampler } from '../snow/relief.ts';

/** 取得物を浮かせる高さ（m） */
const PICKUP_LIFT = 0.5;

interface Slot {
  readonly model: InstancedModel;
  readonly index: number;
}

interface Knock {
  readonly speed: number;
  readonly side: number;
}

/**
 * ステージの配置物の描画（REQ-OBS-04, REQ-OBS-07）。
 * アセットごとに1つのインスタンス群を作り、最初に全部を並べる。毎フレーム変えるのは、
 * 表示範囲のコインの回転、跳ね飛ばし中の障害物、取得済みの取得物だけ。
 */
export class EntityView {
  readonly objects: Object3D[] = [];
  private readonly models = new Map<AssetId, InstancedModel>();
  private readonly slots: Slot[] = [];
  private readonly entities: readonly Entity[];
  private readonly tuning: Tuning;
  private readonly knocks = new Map<number, Knock>();
  private readonly hidden = new Set<number>();
  private readonly dirty = new Set<InstancedModel>();
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler();
  private readonly p = new Vector3();
  private readonly s = new Vector3(1, 1, 1);
  private readonly w = { x: 0, y: 0, z: 0 };
  private readonly path: CoursePath;
  private readonly relief: RoadReliefSampler | null;

  constructor(
    factory: ModelFactory,
    entities: readonly Entity[],
    tuning: Tuning,
    path: CoursePath,
    /** 道路の雪の起伏（012 REQ-SNOW-09）。描く高さに足す */
    relief: RoadReliefSampler | null = null,
  ) {
    this.relief = relief;
    this.entities = entities;
    this.tuning = tuning;
    this.path = path;
    const counts = new Map<AssetId, number>();
    for (const e of entities) counts.set(e.asset, (counts.get(e.asset) ?? 0) + 1);
    for (const [asset, count] of counts) {
      const model = factory.createInstanced(asset, count);
      this.models.set(asset, model);
      this.objects.push(model.object);
    }
    const next = new Map<AssetId, number>();
    for (const e of entities) {
      const index = next.get(e.asset) ?? 0;
      next.set(e.asset, index + 1);
      this.slots.push({ model: this.models.get(e.asset) as InstancedModel, index });
      this.placeStatic(e);
    }
    for (const model of this.models.values()) model.commit();
  }

  /** アセットごとのインスタンス群の数（テスト用） */
  get groupCount(): number {
    return this.models.size;
  }

  private slot(e: Entity): Slot {
    return this.slots[e.id] as Slot;
  }

  private reliefAt(s: number, x: number): number {
    return this.relief ? this.relief.at(s, x) : 0;
  }

  private baseY(e: Entity): number {
    return e.kind === 'coin' || e.kind === 'fuel' ? PICKUP_LIFT : 0;
  }

  private placeStatic(e: Entity, rotY = 0): void {
    const { model, index } = this.slot(e);
    // 道に沿った座標からコースに乗せる（REQ-COURSE-05）
    model.setTransform(
      index,
      this.path.toWorld(e.d, e.x, this.baseY(e) + this.reliefAt(e.d, e.x), this.w),
      rotY + (e.rotY ? Math.PI / 2 : 0) - headingAt(this.path.course, e.d),
    );
    this.dirty.add(model);
  }

  private hide(e: Entity): void {
    if (this.hidden.has(e.id)) return;
    this.hidden.add(e.id);
    const { model, index } = this.slot(e);
    this.m.makeScale(0, 0, 0);
    model.setMatrix(index, this.m);
    this.dirty.add(model);
  }

  /** sim のイベントを受け取る（跳ね飛ばしの速さと向きを覚える） */
  handleEvent(ev: GameEvent, sledX: number): void {
    if (ev.type === 'crash' || ev.type === 'smash') {
      const e = this.entities[ev.entityId];
      if (!e) return;
      this.knocks.set(e.id, { speed: ev.speedBefore, side: e.x >= sledX ? 1 : -1 });
    }
  }

  /**
   * 描画フレームごとに呼ぶ。
   * @param distance ソリの距離（補間済み）
   * @param time sim の時間（hitTime と同じ時計）
   */
  update(distance: number, time: number): void {
    const { collision, scenery } = this.tuning;
    const lo = distance - 40;
    const hi = distance + scenery.fogFar;
    for (const e of this.entities) {
      if (e.d < lo) continue;
      if (e.d > hi) break;
      if (e.kind === 'coin' && !e.hit) {
        this.placeStatic(e, time * collision.coinSpin + e.id);
        continue;
      }
      if (!e.hit) continue;
      if (e.kind === 'coin' || e.kind === 'fuel') this.hide(e);
      else if (e.kind === 'obstacle') this.animateKnock(e, time - e.hitTime);
    }
    for (const model of this.dirty) model.commit();
    this.dirty.clear();
  }

  /** 跳ね飛ばし（REQ-OBS-04）：前方と横へ飛び、回りながら落ちて、最後に消える */
  private animateKnock(e: Entity, t: number): void {
    const { collision, feel } = this.tuning;
    if (t >= collision.knockDuration) {
      this.hide(e);
      return;
    }
    const k = this.knocks.get(e.id) ?? { speed: 30, side: 1 };
    const forward = k.speed * 0.6 * t;
    const up = Math.max(collision.knockUpSpeed * t - 0.5 * feel.gravity * t * t, 0);
    const sideways = k.side * 4 * t;
    const spin = t * 9;
    const shrink = 1 - Math.max((t / collision.knockDuration - 0.7) / 0.3, 0);
    const { model, index } = this.slot(e);
    // 道に沿った座標で動かしてから、コースに乗せる
    const d = e.d + forward;
    const w = this.path.toWorld(d, e.x + sideways, up + this.reliefAt(d, e.x + sideways), this.w);
    this.p.set(w.x, w.y, w.z);
    const heading = headingAt(this.path.course, d);
    this.q.setFromEuler(
      this.e.set(-spin, k.side * spin * 0.6 - heading, k.side * spin * 0.4, 'YXZ'),
    );
    this.s.setScalar(Math.max(shrink, 0.001));
    this.m.compose(this.p, this.q, this.s);
    model.setMatrix(index, this.m);
    this.dirty.add(model);
  }
}
