import { CircleGeometry, Group, Mesh, MeshBasicMaterial, type Object3D } from 'three';
import type { Tuning } from '../../config/tuning.ts';
import { JetFlame } from '../fx/JetFlame.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';
import { sledPitch, sledTilt } from './sledPose.ts';

/** 描画するソリの状態（sim の値を補間し、コースに乗せたもの） */
export interface SledPose {
  /** ソリのワールド座標 */
  readonly world: { readonly x: number; readonly y: number; readonly z: number };
  /** 真下の地面のワールド座標 */
  readonly ground: { readonly x: number; readonly y: number; readonly z: number };
  /** 道の向き（011） */
  readonly heading: number;
  /** 勾配（011） */
  readonly grade: number;
  /** 地面からの高さ */
  readonly y: number;
  readonly vx: number;
  /** トリックの回転角（rad） */
  readonly spin: number;
  /** 路面の横の傾き（m/m。カーブのバンク。011 REQ-COURSE-10）。省略時は 0 */
  readonly tilt?: number;
}

/** 乗り手を置く座席の位置（player.sled.glb の座面。ソリの原点から） */
export const RIDER_SEAT: readonly [number, number, number] = [0, 0.2, 0.15];
/** 足元の影の半径（m。前後は SHADOW_STRETCH 倍）。ソリのモデル（幅 0.86m、長さ 1.0m）に合わせる */
const SHADOW_RADIUS = 0.55;
const SHADOW_STRETCH = 1.2;

/** ソリ・乗り手・ジェット・炎・足元の影（REQ-SLED-19, REQ-FEEL-06, 07） */
export class SledView {
  readonly objects: Object3D[];
  readonly flame = new JetFlame();
  private readonly body = new Group();
  private readonly shadow: Mesh;
  private readonly tuning: Tuning;

  constructor(factory: ModelFactory, tuning: Tuning) {
    this.tuning = tuning;
    const sled = factory.create('player.sled');
    const rider = factory.create('player.rider');
    rider.position.set(...RIDER_SEAT);
    // ジェットエンジンはソリのモデルに含まれる（左右の後ろ。炎の噴射口は JetFlame の NOZZLES）
    this.body.add(sled, rider, this.flame.object);

    this.shadow = new Mesh(
      new CircleGeometry(SHADOW_RADIUS, 16).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      }),
    );
    this.shadow.scale.set(1, 1, SHADOW_STRETCH);
    this.objects = [this.body, this.shadow];
  }

  update(p: SledPose): void {
    const { roll, yaw } = sledTilt(p.vx, this.tuning.sledView);
    const pitch = sledPitch(p.grade);
    this.body.position.set(p.world.x, p.world.y, p.world.z);
    const bank = Math.atan(p.tilt ?? 0);
    this.body.rotation.set(pitch, yaw + p.spin - p.heading, roll + bank, 'YXZ');
    // 影は地面に残し、高く跳ぶほど薄く小さくする
    const k = 1 / (1 + p.y * 0.35);
    this.shadow.position.set(p.ground.x, p.ground.y + 0.02, p.ground.z);
    this.shadow.rotation.set(pitch, -p.heading, bank, 'YXZ');
    this.shadow.scale.set(k, 1, SHADOW_STRETCH * k);
    (this.shadow.material as MeshBasicMaterial).opacity = 0.25 * k;
  }
}
