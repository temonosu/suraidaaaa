import {
  Box3,
  CircleGeometry,
  CustomBlending,
  Group,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type Object3D,
} from 'three';
import type { SnowTuning, TitleTuning } from '../../config/tuning.ts';
import { RIVAL_COLORS } from '../../sim/rival/rival.ts';
import type { CoursePath } from '../../sim/stage/course.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';
import { rasterizeImprint, type Imprint, type PlacedImprint } from '../snow/imprint.ts';
import { collectTriangles } from '../snow/imprintMesh.ts';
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
import { applySledTint, SHADOW_COLOR, SHADOW_OPACITY, SHADOW_ORDER, softDisc } from './SledView.ts';

/** 地面に着く所（ひざ・手・足先）の骨。骨は関節の中心なので、体の厚みの分だけ持ち上げる */
const CONTACT_BONES = ['LowerLegL', 'LowerLegR', 'HandL', 'HandR', 'FootL', 'FootR'];
const SKIN = 0.035;

/** 足元の影（ソリの影と同じ描き方。体の下に細長く敷く） */
const SHADOW_SIZE: readonly [number, number] = [0.32, 0.5];

const UP = new Vector3(0, 1, 0);

/** 雪に埋もれた所の跡のマスの大きさと、深さをぼかす半径（m。近くの雪の網目は 10cm × 15cm） */
const IMPRINT_CELL = 0.02;
const IMPRINT_BLUR = 0.1;

/** 跡を作るのに使う雪の値 */
export type TitleSnowTuning = Pick<SnowTuning, 'snowDepth' | 'rimRadius' | 'rimWidth'>;

/** 置いたソリの足元の影（幅・長さの半分。m） */
const SLED_SHADOW_SIZE: readonly [number, number] = [0.55, 0.75];

interface PlacedSled {
  readonly holder: Group;
  readonly shadow: Mesh;
  /** 回したあとの形の一番低い所が地面に着く高さ（m） */
  readonly lift: number;
  /** 回したあとの形の真ん中（ソリの原点から。影を置く所） */
  readonly center: Vector3;
  /** 雪に埋もれた所の跡（雪の値がないときは null） */
  readonly imprint: Imprint | null;
}

interface Crawler {
  readonly holder: Group;
  readonly shadow: Mesh;
  readonly rig: RiderRig;
  readonly pose: PoseState;
  /** 地面に着く高さ（m） */
  readonly lift: number;
  readonly phase: number;
  /** 雪に埋もれた所の跡（雪の値がないときは null） */
  readonly imprint: Imprint | null;
}

/**
 * タイトルの、四つん這いの乗り手 4 人と、その後ろに乱雑に置いたソリ（007 REQ-FLOW-01）。
 * スタート地点の道の上に、奥・左から手前・右へ斜めに並べ、ゆっくり体を上下させる。
 * マテリアルはプレイヤーの乗り手と共有する（新しいシェーダーを作らない）
 */
export class TitleRiders {
  readonly object = new Group();
  private readonly crawlers: Crawler[] = [];
  /** 4 人の後ろに乱雑に置いたソリ */
  private readonly sleds: PlacedSled[] = [];
  private readonly tuning: TitleTuning;
  private clock = 0;
  private readonly at = { x: 0, y: 0, z: 0 };
  private readonly tmp = new Vector3();
  private readonly snow: TitleSnowTuning | null;
  private placed: PlacedImprint[] | null = null;
  private placedAt = Number.NaN;

  /** snow を渡すと、雪に埋もれた所の跡を作る（埋もれた所の圧雪。placedImprints） */
  constructor(factory: ModelFactory, tuning: TitleTuning, snow?: TitleSnowTuning) {
    this.tuning = tuning;
    this.snow = snow ?? null;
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
    for (const def of tuning.sleds) {
      const model = factory.create('player.sled');
      if (def.color !== 'player') {
        applySledTint(model, RIVAL_COLORS[def.color % RIVAL_COLORS.length] ?? 0xffffff);
      }
      const tilt = new Group();
      tilt.rotation.set(def.pitch, 0, def.roll, 'ZXY');
      tilt.add(model);
      tilt.traverse((o) => (o.renderOrder = SHADOW_ORDER + 1));
      const holder = new Group();
      holder.add(tilt);
      holder.updateMatrixWorld(true);
      const box = new Box3().setFromObject(holder, true);
      // 一番低い所を雪の高さに合わせてから、少し沈める
      const lift = -box.min.y - tuning.sledSink;
      const center = box.getCenter(new Vector3()).setY(0);
      const shadow = new Mesh(shadowGeometry, shadowMaterial);
      shadow.renderOrder = SHADOW_ORDER;
      shadow.scale.set(SLED_SHADOW_SIZE[0], 1, SLED_SHADOW_SIZE[1]);
      this.object.add(holder, shadow);
      const sledLift = Number.isFinite(lift) ? lift : 0;
      this.sleds.push({
        holder,
        shadow,
        lift: sledLift,
        center,
        imprint: this.makeImprint(holder, -sledLift),
      });
    }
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
      // 地面に着く高さから少し沈め、ひざと手を雪に埋もれさせる
      const lift = this.groundLift(holder, body) - tuning.riderSink;
      // 4 人は同じ形・同じ姿勢なので、跡は最初の 1 人から作って使い回す
      const first = this.crawlers[0];
      this.crawlers.push({
        holder,
        shadow,
        rig,
        pose,
        lift,
        phase: i * 1.7,
        imprint: first ? first.imprint : this.makeImprint(holder, -lift),
      });
    }
  }

  /** 物（原点に置いた holder）の、雪の面 groundY（holder の空間）より下に出た所の跡 */
  private makeImprint(holder: Group, groundY: number): Imprint | null {
    const snow = this.snow;
    if (!snow) return null;
    holder.updateMatrixWorld(true);
    return rasterizeImprint(collectTriangles(holder, holder), groundY, {
      cell: IMPRINT_CELL,
      rimRadius: snow.rimRadius,
      rimWidth: snow.rimWidth,
      fullRimDepth: snow.snowDepth / 2,
      blur: IMPRINT_BLUR,
    });
  }

  /**
   * スタート地点（ソリの原点の道の距離 distance）を基準にした、雪に埋もれた所の跡の置き場所。
   * distance が変わらなければ同じ配列を返す（描き直さないため）
   */
  placedImprints(distance: number): readonly PlacedImprint[] {
    if (this.placed && Math.abs(distance - this.placedAt) < 0.01) return this.placed;
    const t = this.tuning;
    const list: PlacedImprint[] = [];
    this.sleds.forEach((sl, i) => {
      const def = t.sleds[i];
      if (def && sl.imprint) {
        list.push({ imprint: sl.imprint, s: distance + def.ahead, x: def.x, yaw: def.yaw });
      }
    });
    this.crawlers.forEach((c, i) => {
      if (!c.imprint) return;
      list.push({
        imprint: c.imprint,
        s: distance + (t.ahead[i] ?? 0),
        x: t.x[i] ?? 0,
        yaw: t.yaw,
      });
    });
    this.placed = list;
    this.placedAt = distance;
    return list;
  }

  /** 置いたソリ（テスト用） */
  get sledObjects(): readonly Object3D[] {
    return this.sleds.map((s) => s.holder);
  }

  /** 四つん這いの乗り手（テスト用） */
  get crawlerObjects(): readonly Object3D[] {
    return this.crawlers.map((c) => c.holder);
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
    this.sleds.forEach((sl, i) => {
      const def = t.sleds[i];
      if (!def) return;
      const s = distance + def.ahead;
      const ground = groundAt(s, def.x);
      path.toWorld(s, def.x, ground + sl.lift, this.at);
      sl.holder.position.set(this.at.x, this.at.y, this.at.z);
      const yaw = -path.sample(s).heading + def.yaw;
      sl.holder.rotation.set(0, yaw, 0);
      const c = this.tmp.copy(sl.center).applyAxisAngle(UP, yaw);
      sl.shadow.position.set(this.at.x + c.x, this.at.y - sl.lift + 0.02, this.at.z + c.z);
      sl.shadow.rotation.set(0, yaw, 0);
    });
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
