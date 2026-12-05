import { Group, type Object3D, type Vector3 } from 'three';
import type { Tuning } from '../../config/tuning.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';
import {
  applyPose,
  composePose,
  createPoseState,
  createRiderMotion,
  createRiderRig,
  kickRider,
  resetRig,
  stepRiderMotion,
  type RiderInput,
  type RiderKick,
  type RiderMotion,
  type RiderRig,
} from './riderPose.ts';

/**
 * 乗り手の原点（立ったときの足元）を置く位置（ソリの原点から）。
 * ソリの後ろの腰掛け（高さ約 0.38m、背もたれは z = 0.4m）に座らせ、腰の高さは姿勢で下げる
 */
export const RIDER_SEAT: readonly [number, number, number] = [0, 0.2, 0.27];
/** 仮アセット（カプセル）の位置。カプセルの中心を座面の上に置く */
const PLACEHOLDER_SEAT: readonly [number, number, number] = [0, 0.2, 0.15];

/**
 * ソリに座る乗り手（002 REQ-SLED-23〜27）。
 * 骨格付きの glTF があれば骨を回して座らせ、なければ仮アセットを置いて、上体の傾きだけを体全体で表す
 */
export class RiderView {
  readonly object = new Group();
  private readonly model: Object3D;
  private readonly rig: RiderRig | null;
  private readonly tuning: Tuning;
  private motion: RiderMotion = createRiderMotion();
  private readonly pose = createPoseState();

  constructor(factory: ModelFactory, tuning: Tuning) {
    this.tuning = tuning;
    this.object.name = 'rider';
    const skinned = factory.createSkinned('player.rider');
    const rig = skinned ? createRiderRig(skinned) : null;
    if (skinned && rig) {
      this.model = skinned;
      this.rig = rig;
      this.object.position.set(...RIDER_SEAT);
      // 骨を動かすと元の範囲からはみ出すので、視錐台カリングをしない
      skinned.traverse((o) => (o.frustumCulled = false));
    } else {
      this.model = factory.create('player.rider');
      this.rig = null;
      this.object.position.set(...PLACEHOLDER_SEAT);
    }
    this.object.add(this.model);
    this.update(IDLE, 0);
  }

  /** 骨で姿勢をとっているか（テストとデバッグ用） */
  get skinned(): boolean {
    return this.rig !== null;
  }

  /** 描画フレームごとに呼ぶ。dt は実時間（s） */
  update(input: RiderInput, dt: number): void {
    const t = this.tuning.rider;
    stepRiderMotion(this.motion, input, dt, t);
    const p = composePose(this.motion, t, input.speedRatio, this.pose);
    if (this.rig) {
      applyPose(this.rig, p);
    } else {
      // 仮アセット：上体の傾きと曲げだけを体全体で表す
      this.model.rotation.set(-p.bend * 0.5, -p.twist * 0.5, -p.roll * 0.6, 'YXZ');
    }
  }

  /** 頭の骨の位置（ワールド）。骨格がなければ null（007 REQ-FLOW-11 のワイプが顔を追う） */
  headPosition(out: Vector3): Vector3 | null {
    if (!this.rig) return null;
    return this.rig.bones.Head.bone.getWorldPosition(out);
  }

  /** 出来事による反動（REQ-SLED-25） */
  kick(k: RiderKick): void {
    kickRider(this.motion, k, this.tuning.rider);
  }

  /** ステージのやり直しで、動きを最初に戻す */
  reset(): void {
    this.motion = createRiderMotion();
    if (this.rig) resetRig(this.rig);
    this.update(IDLE, 0);
  }
}

const IDLE: RiderInput = {
  vx: 0,
  maxVx: 1,
  sharp: 0,
  boosting: false,
  airborne: false,
  finished: false,
  speedRatio: 0,
};
