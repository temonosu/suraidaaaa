import {
  CircleGeometry,
  CustomBlending,
  Group,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type Object3D,
} from 'three';
import type { TitleTuning } from '../../config/tuning.ts';
import type { CoursePath } from '../../sim/stage/course.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';
import {
  applyPose,
  CRAWL,
  CRAWL_PITCH,
  createPoseState,
  createRiderRig,
  poseInto,
  type PoseState,
  type RiderRig,
} from './riderPose.ts';
import { SHADOW_COLOR, SHADOW_OPACITY, SHADOW_ORDER, softDisc } from './SledView.ts';

/** 地面に着く所（ひざ・手・足先）の骨。骨は関節の中心なので、体の厚みの分だけ持ち上げる */
const CONTACT_BONES = ['LowerLegL', 'LowerLegR', 'HandL', 'HandR', 'FootL', 'FootR'];
const SKIN = 0.035;

/** 足元の影（ソリの影と同じ描き方。体の下に細長く敷く） */
const SHADOW_SIZE: readonly [number, number] = [0.32, 0.5];

interface Crawler {
  readonly holder: Group;
  readonly shadow: Mesh;
  readonly rig: RiderRig;
  readonly pose: PoseState;
  /** 地面に着く高さ（m） */
  readonly lift: number;
  readonly phase: number;
}

/**
 * タイトルの、四つん這いの乗り手 4 人（007 REQ-FLOW-01）。
 * スタート地点の道の上に、奥・左から手前・右へ斜めに並べ、ゆっくり体を上下させる。
 * マテリアルはプレイヤーの乗り手と共有する（新しいシェーダーを作らない）
 */
export class TitleRiders {
  readonly object = new Group();
  private readonly crawlers: Crawler[] = [];
  private readonly tuning: TitleTuning;
  private clock = 0;
  private readonly at = { x: 0, y: 0, z: 0 };
  private readonly tmp = new Vector3();

  constructor(factory: ModelFactory, tuning: TitleTuning) {
    this.tuning = tuning;
    this.object.name = 'title-riders';
    this.object.visible = false;
    const n = Math.min(tuning.ahead.length, tuning.x.length);
    const shadowMaterial = new MeshBasicMaterial({
      color: SHADOW_COLOR,
      map: softDisc(),
      blending: CustomBlending,
      opacity: SHADOW_OPACITY,
      depthTest: false,
      depthWrite: false,
    });
    const shadowGeometry = new CircleGeometry(1, 16).rotateX(-Math.PI / 2);
    for (let i = 0; i < n; i++) {
      const model = factory.createSkinned('player.rider');
      const rig = model ? createRiderRig(model) : null;
      // 骨格付きのモデルがなければ出さない（仮アセットでは四つん這いにできない）
      if (!model || !rig) break;
      const pose = poseInto(CRAWL, createPoseState());
      applyPose(rig, pose);
      model.traverse((o) => {
        o.frustumCulled = false;
        o.renderOrder = SHADOW_ORDER + 1;
      });
      const shadow = new Mesh(shadowGeometry, shadowMaterial);
      shadow.renderOrder = SHADOW_ORDER;
      shadow.scale.set(SHADOW_SIZE[0], 1, SHADOW_SIZE[1]);
      this.object.add(shadow);
      const holder = new Group();
      const body = new Group();
      body.rotation.x = -CRAWL_PITCH;
      body.add(model);
      holder.add(body);
      this.object.add(holder);
      this.crawlers.push({
        holder,
        shadow,
        rig,
        pose,
        lift: this.groundLift(holder, body),
        phase: i * 1.7,
      });
    }
  }

  /** 人数（骨格付きのモデルがないときは 0） */
  get count(): number {
    return this.crawlers.length;
  }

  /** 地面に着く所の一番低い骨が、体の厚みの分だけ地面より上に来る高さ */
  private groundLift(holder: Group, body: Group): number {
    holder.updateMatrixWorld(true);
    let min = Infinity;
    for (const name of CONTACT_BONES) {
      const bone = findBone(body, name);
      if (!bone) continue;
      min = Math.min(min, holder.worldToLocal(bone.getWorldPosition(this.tmp)).y);
    }
    return Number.isFinite(min) ? SKIN - min : 0;
  }

  setVisible(visible: boolean): void {
    this.object.visible = visible;
  }

  /**
   * スタート地点（ソリの原点の道の距離 distance）を基準に並べ、動かす。
   * groundAt は道の雪の起伏の高さ（m）
   */
  update(
    path: CoursePath,
    distance: number,
    groundAt: (s: number, x: number) => number,
    dt: number,
  ): void {
    if (!this.object.visible) return;
    this.clock += dt;
    const t = this.tuning;
    this.crawlers.forEach((c, i) => {
      const s = distance + (t.ahead[i] ?? 0);
      const x = t.x[i] ?? 0;
      const w = this.clock * t.bobFreq * Math.PI * 2 + c.phase;
      const bob = t.bobAmp * Math.sin(w);
      path.toWorld(s, x, groundAt(s, x) + c.lift + bob, this.at);
      c.holder.position.set(this.at.x, this.at.y, this.at.z);
      c.holder.rotation.set(0, -path.sample(s).heading + t.yaw, 0);
      // 影は体の中ほど（腰と肩の間）の地面に置く
      c.holder.updateMatrixWorld();
      const mid = c.holder.localToWorld(this.tmp.set(0, 0, -0.5));
      c.shadow.position.set(mid.x, this.at.y - c.lift - bob + 0.02, mid.z);
      c.shadow.rotation.set(0, c.holder.rotation.y, 0);
      // 頭を少しかしげ、体の上下に合わせて頭の高さも少し変える
      c.pose.headRoll = 0.18 * Math.sin(w * 0.5);
      c.pose.headPitch = CRAWL.headPitch + 0.08 * Math.sin(w);
      applyPose(c.rig, c.pose);
    });
  }
}

function findBone(root: Object3D, name: string): Object3D | undefined {
  let found: Object3D | undefined;
  root.traverse((o) => {
    if (!found && o.name.replace(/[^A-Za-z0-9]/g, '') === name) found = o;
  });
  return found;
}
