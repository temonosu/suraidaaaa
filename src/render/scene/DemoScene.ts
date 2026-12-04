import {
  CircleGeometry,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Color,
} from 'three';
import type { AssetId } from '../../config/assets.ts';
import type { Tuning } from '../../config/tuning.ts';
import type { InstancedModel, ModelFactory } from '../models/ModelFactory.ts';

/** タイル1枚の中での配置（タイルの手前端が z = 0、奥へ向かって負） */
export interface Placement {
  readonly id: AssetId;
  readonly x: number;
  readonly y?: number;
  readonly z: number;
  readonly rotationY?: number;
  /** variableLength のアセットの長さ */
  readonly length?: number;
  readonly tint?: number;
}

/** 一軒家の色合い（色違いを出す） */
const HOUSE_TINTS = [0xffffff, 0xf3e3ff, 0xffe9d6, 0xe3f0ff, 0xf0ffe6] as const;

/**
 * 住宅街のタイル1枚分の配置を作る（REQ-SETUP-17）。
 * 決まった並びにして、毎回同じ見た目にする。ステージ生成の本実装は 004 で行う。
 */
export function buildTileLayout(tileLength: number, roadWidth: number): Placement[] {
  const half = roadWidth / 2;
  const out: Placement[] = [];
  const intersection = 6; // タイルの奥にある交差点の幅
  const streetEnd = tileLength - intersection;

  for (const side of [-1, 1] as const) {
    // 塀と生け垣（道の端から 0.6m 外側）。交差点の手前で途切れる
    const wallX = side * (half + 0.6);
    const wallLen = streetEnd * 0.55;
    const hedgeLen = streetEnd - wallLen;
    const first: AssetId = side < 0 ? 'env.block-wall' : 'env.hedge';
    const second: AssetId = side < 0 ? 'env.hedge' : 'env.block-wall';
    out.push({ id: first, x: wallX, z: -wallLen / 2, length: wallLen });
    out.push({ id: second, x: wallX, z: -(wallLen + hedgeLen / 2), length: hedgeLen });

    // 家並み（塀の外側）。1か所だけアパートにする
    const slots = Math.floor(streetEnd / 12);
    for (let i = 0; i < slots; i++) {
      const z = -(6 + i * 12);
      const isApartment = i === (side < 0 ? 2 : 1);
      if (isApartment) {
        out.push({ id: 'env.apartment', x: side * (half + 1.1 + 4), z, rotationY: Math.PI / 2 });
      } else {
        const tint = HOUSE_TINTS[(i + (side > 0 ? 2 : 0)) % HOUSE_TINTS.length];
        out.push({
          id: 'env.house',
          x: side * (half + 1.1 + 3.5),
          z,
          ...(tint === undefined ? {} : { tint }),
        });
      }
    }

    // 電柱（30m 間隔）と、次の電柱までの電線
    const poleX = side * (half + 0.25);
    for (let z = -10; z > -tileLength; z -= 30) {
      out.push({ id: 'obs.utility-pole', x: poleX, z });
      out.push({ id: 'env.wires', x: poleX, z: z - 15, length: 30 });
    }
  }

  // 自販機（道路側に少しはみ出す）
  out.push({ id: 'obs.vending-machine', x: half - 0.3, z: -24, rotationY: -Math.PI / 2 });
  // 交差点の手前の「止まれ」とカーブミラー
  out.push({ id: 'env.road-mark-stop', x: -half / 2, y: 0.01, z: -(streetEnd - 2) });
  out.push({ id: 'env.curve-mirror', x: -(half + 0.3), z: -(streetEnd + 0.5) });
  return out;
}

interface InstancedGroup {
  readonly model: InstancedModel;
  readonly placements: readonly Placement[];
}

/**
 * 仮アセットで組んだ住宅街のデモシーン（REQ-SETUP-17）。
 * ソリとカメラは原点付近に固定し、景色のタイルを手前に流して前進しているように見せる。
 */
export class DemoScene {
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;

  private readonly groups: InstancedGroup[] = [];
  private readonly tileCount: number;
  private travelled = 0;
  private prevTravelled = 0;

  private readonly tuning: Tuning;

  constructor(factory: ModelFactory, tuning: Tuning) {
    this.tuning = tuning;
    const { render, demo } = tuning;
    this.camera = new PerspectiveCamera(render.fov, 1, render.near, render.far);

    // 空とフォグ（雪の昼。天候は product.md O1 で未決のため仮）
    const sky = 0xcdd7e3;
    this.scene.background = new Color(sky);
    this.scene.fog = new Fog(sky, demo.fogNear, demo.fogFar);

    // ライト（影は使わない）
    this.scene.add(new HemisphereLight(0xe6eefa, 0xaab4c2, 2.0));
    const sun = new DirectionalLight(0xffffff, 1.6);
    sun.position.set(5, 10, 7);
    this.scene.add(sun);

    // 地面と道路は動かさない（Z 方向に十分長い平面）
    const span = 600;
    const ground = factory.create('env.snow-ground');
    ground.scale.set(span, 1, span);
    ground.position.set(0, -0.02, -span / 2 + 20);
    this.scene.add(ground);
    const road = factory.create('env.road');
    road.scale.set(demo.roadWidth, 1, span);
    road.position.set(0, 0, -span / 2 + 20);
    this.scene.add(road);

    this.addSled(factory);

    // 景色のタイル。カメラの後方からフォグの奥までを途切れずに覆う枚数を用意する
    const behind = 20;
    this.tileCount = Math.ceil((demo.fogFar + behind) / demo.tileLength) + 1;
    const layout = buildTileLayout(demo.tileLength, demo.roadWidth);
    const byId = new Map<AssetId, Placement[]>();
    for (const p of layout) byId.set(p.id, [...(byId.get(p.id) ?? []), p]);
    for (const [id, placements] of byId) {
      const model = factory.createInstanced(id, placements.length * this.tileCount);
      this.scene.add(model.object);
      this.groups.push({ model, placements });
      placements.forEach((p, i) => {
        if (p.tint === undefined) return;
        for (let t = 0; t < this.tileCount; t++) model.setTint(t * placements.length + i, p.tint);
      });
    }
    this.applyTuning();
    this.layoutTiles(0);
  }

  private addSled(factory: ModelFactory): void {
    const sled = factory.create('player.sled');
    const rider = factory.create('player.rider');
    rider.position.set(0, 0.4, 0.1);
    sled.add(rider);
    const jet = factory.create('player.jet');
    jet.position.set(0, 0.15, 1.1);
    sled.add(jet);
    // 足元の丸い影
    const shadow = new Mesh(
      new CircleGeometry(0.8, 16).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      }),
    );
    shadow.scale.set(1, 1, 1.4);
    shadow.position.y = 0.02;
    this.scene.add(shadow);
    this.scene.add(sled);
  }

  /** 調整値（フォグ、カメラ）をシーンに反映する。lil-gui から変更されたときにも呼ぶ */
  applyTuning(): void {
    const { render, demo } = this.tuning;
    if (this.scene.fog instanceof Fog) {
      this.scene.fog.near = demo.fogNear;
      this.scene.fog.far = demo.fogFar;
    }
    this.camera.fov = render.fov;
    this.camera.position.set(...demo.cameraOffset);
    this.camera.lookAt(...demo.lookAt);
    this.camera.updateProjectionMatrix();
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** 固定ステップごとに呼ぶ */
  update(dt: number): void {
    this.prevTravelled = this.travelled;
    this.travelled += this.tuning.demo.scrollSpeed * dt;
  }

  /** 描画の直前に呼ぶ。alpha で前後のステップの間を補間する */
  prepareRender(alpha: number): void {
    const t = this.prevTravelled + (this.travelled - this.prevTravelled) * alpha;
    this.layoutTiles(t);
  }

  private layoutTiles(travelled: number): void {
    const { tileLength } = this.tuning.demo;
    const offset = travelled % tileLength;
    // 1枚目は手前（カメラの後方）から始める
    const startZ = offset + tileLength;
    for (const { model, placements } of this.groups) {
      for (let t = 0; t < this.tileCount; t++) {
        const tileZ = startZ - t * tileLength;
        placements.forEach((p, i) => {
          model.setTransform(
            t * placements.length + i,
            { x: p.x, y: p.y ?? 0, z: tileZ + p.z },
            p.rotationY ?? 0,
            p.length ?? 1,
          );
        });
      }
      model.commit();
    }
  }
}
