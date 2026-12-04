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
import { buildTileLayout, type Placement } from '../game/sceneryLayout.ts';
import type { InstancedModel, ModelFactory } from '../models/ModelFactory.ts';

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
