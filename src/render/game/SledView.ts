import { CircleGeometry, Group, Mesh, MeshBasicMaterial, type Object3D } from 'three';
import type { Tuning } from '../../config/tuning.ts';
import { JetFlame } from '../fx/JetFlame.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';
import { sledTilt } from './sledPose.ts';

/** 描画するソリの状態（sim の値を補間したもの） */
export interface SledPose {
  readonly x: number;
  readonly y: number;
  /** ワールド z */
  readonly z: number;
  readonly vx: number;
  /** トリックの回転角（rad） */
  readonly spin: number;
}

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
    rider.position.set(0, 0.4, 0.1);
    const jet = factory.create('player.jet');
    jet.position.set(0, 0.15, 1.1);
    this.body.add(sled, rider, jet, this.flame.object);

    this.shadow = new Mesh(
      new CircleGeometry(0.8, 16).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      }),
    );
    this.shadow.scale.set(1, 1, 1.4);
    this.objects = [this.body, this.shadow];
  }

  update(p: SledPose): void {
    const { roll, yaw } = sledTilt(p.vx, this.tuning.sledView);
    this.body.position.set(p.x, p.y, p.z);
    this.body.rotation.set(0, yaw + p.spin, roll, 'YXZ');
    // 影は地面に残し、高く跳ぶほど薄く小さくする
    const k = 1 / (1 + p.y * 0.35);
    this.shadow.position.set(p.x, 0.02, p.z);
    this.shadow.scale.set(k, 1, 1.4 * k);
    (this.shadow.material as MeshBasicMaterial).opacity = 0.25 * k;
  }
}
