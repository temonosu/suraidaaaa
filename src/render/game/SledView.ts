import {
  CircleGeometry,
  Color,
  CustomBlending,
  DataTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import type { Tuning } from '../../config/tuning.ts';
import { JetFlame } from '../fx/JetFlame.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';
import { RiderView } from './RiderView.ts';
import { driftTilt, sledPitch, sledTilt } from './sledPose.ts';
import { sunShadow } from './sunShadow.ts';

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
  /** 急旋回の振り出し（−1..1。002 REQ-SLED-22）。省略時は 0 */
  readonly drift?: number;
}

/** 足元の影の長さの方向の半径（m。太陽の影の長さの半分を足す）と幅の半径。ソリのモデル（幅 0.86m、長さ 1.0m）に合わせる */
const SHADOW_RADIUS = 0.55;
const SHADOW_HALF_WIDTH = 0.5;
/** 影の色（朝の陰の青み）と濃さ（012 REQ-SNOW-11） */
export const SHADOW_COLOR = 0x1b2850;
export const SHADOW_OPACITY = 0.38;
/** 影を描く順番（地面などの 0 の後） */
export const SHADOW_ORDER = 1;

/** 中心から外へ薄くなる丸のアルファ（起動時に1回作る） */
export function softDisc(size = 64): DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2;
      const t = Math.min(Math.max((1 - r) / 0.55, 0), 1);
      const i = (y * size + x) * 4;
      data.set([255, 255, 255, Math.round(255 * t * t * (3 - 2 * t))], i);
    }
  }
  const tex = new DataTexture(data, size, size);
  tex.needsUpdate = true;
  return tex;
}

/** ソリ・乗り手・ジェット・炎・足元の影（REQ-SLED-19, REQ-FEEL-06, 07） */
export class SledView {
  readonly objects: Object3D[];
  readonly flame = new JetFlame();
  /** ソリに座る乗り手（REQ-SLED-23〜27） */
  readonly rider: RiderView;
  private readonly body = new Group();
  private readonly shadow: Mesh;
  private readonly tuning: Tuning;
  private readonly shadowOffset = new Vector3();

  constructor(factory: ModelFactory, tuning: Tuning, tint?: number) {
    this.tuning = tuning;
    const sled = factory.create('player.sled');
    if (tint !== undefined) applySledTint(sled, tint);
    this.rider = new RiderView(factory, tuning);
    const rider = this.rider.object;
    // ジェットエンジンはソリのモデルに含まれる（左右の後ろ。炎の噴射口は JetFlame の NOZZLES）
    this.body.add(sled, rider, this.flame.object);
    // ソリと乗り手は影の後に描く（影がソリに重ならない）
    for (const part of [sled, rider]) part.traverse((o) => (o.renderOrder = SHADOW_ORDER + 1));

    this.shadow = new Mesh(
      new CircleGeometry(SHADOW_RADIUS, 16).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: SHADOW_COLOR,
        map: softDisc(),
        // 影は雪の凹凸（ソリの溝、押し固めていない雪）の上に重ねて見せるため、奥行きで隠さない。
        // 不透明の物の列で、地面の後・ソリの前に描く（renderOrder）。半透明の合成は CustomBlending で行う
        blending: CustomBlending,
        opacity: SHADOW_OPACITY,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.shadow.renderOrder = SHADOW_ORDER;
    this.objects = [this.body, this.shadow];
  }

  setVisible(visible: boolean): void {
    this.body.visible = visible;
    this.shadow.visible = visible;
  }

  update(p: SledPose): void {
    const tilt = sledTilt(p.vx, this.tuning.sledView);
    const drift = driftTilt(p.drift ?? 0, this.tuning.sledView);
    const roll = Math.min(Math.max(tilt.roll + drift.roll, -1.2), 1.2);
    const yaw = tilt.yaw + drift.yaw;
    const pitch = sledPitch(p.grade);
    this.body.position.set(p.world.x, p.world.y, p.world.z);
    const bank = Math.atan(p.tilt ?? 0);
    this.body.rotation.set(pitch, yaw + p.spin - p.heading, roll + bank, 'YXZ');
    // 影は地面に残し、太陽と逆向きに長く伸ばす（012 REQ-SNOW-11）。高く跳ぶほど薄く小さくする
    const k = 1 / (1 + p.y * 0.35);
    const l = this.tuning.light;
    const sun = sunShadow(l.sunElevation, l.sunAzimuth, l.shadowHeight);
    const half = (sun.length / 2) * k;
    this.shadow.rotation.set(pitch, -p.heading, bank, 'YXZ');
    // 路面の傾きの面の中で、影の向き（ワールド）へ回す
    this.shadow.rotateY(Math.atan2(sun.dx, sun.dz) + p.heading);
    this.shadow.scale.set(
      (SHADOW_HALF_WIDTH / SHADOW_RADIUS) * k,
      1,
      ((SHADOW_RADIUS + half) / SHADOW_RADIUS) * k,
    );
    const o = this.shadowOffset.set(0, 0, half).applyQuaternion(this.shadow.quaternion);
    this.shadow.position.set(p.ground.x + o.x, p.ground.y + 0.02 + o.y, p.ground.z + o.z);
    (this.shadow.material as MeshBasicMaterial).opacity = SHADOW_OPACITY * k;
  }
}

/** 敵 NPC 用にソリの色味を変える（元の共有マテリアルは汚さずに複製してティントを掛ける） */
export function applySledTint(root: Object3D, hex: number): void {
  const tintColor = new Color(hex);
  const emissiveTint = tintColor.clone().multiplyScalar(0.18);
  const cloned = new Map<Material, Material>();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const tintOne = (mat: Material): Material => {
      let next = cloned.get(mat);
      if (!next) {
        next = mat.clone();
        if ('color' in next && next.color instanceof Color) {
          next.color.lerp(tintColor, 0.65);
        }
        if ('emissive' in next && next.emissive instanceof Color) {
          next.emissive.add(emissiveTint);
        }
        cloned.set(mat, next);
      }
      return next;
    };
    o.material = Array.isArray(o.material) ? o.material.map(tintOne) : tintOne(o.material);
  });
}
