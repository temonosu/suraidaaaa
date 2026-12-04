import { Color, DirectionalLight, Fog, HemisphereLight, Scene, type Object3D } from 'three';
import type { Tuning } from '../../config/tuning.ts';
import type { GameEvent } from '../../sim/game/events.ts';
import type { GameSim } from '../../sim/game/GameSim.ts';
import { FollowCamera } from '../camera/FollowCamera.ts';
import { flameScale, speedLineIntensity, sprayRate } from '../fx/intensity.ts';
import { SnowSpray } from '../fx/SnowSpray.ts';
import { SpeedLines } from '../fx/SpeedLines.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';
import { EntityView } from './EntityView.ts';
import { Scenery } from './Scenery.ts';
import { SledView } from './SledView.ts';

/** 地面と道路の平面の長さ（ソリに合わせて動かす） */
const GROUND_SPAN = 400;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** ゲーム画面の 3D シーン。sim の状態を読んで描くだけで、sim は書き換えない */
export class GameView {
  readonly scene = new Scene();
  readonly follow: FollowCamera;
  private readonly factory: ModelFactory;
  private readonly tuning: Tuning;
  private readonly scenery: Scenery;
  private readonly sled: SledView;
  private readonly spray = new SnowSpray();
  private readonly lines = new SpeedLines();
  private readonly ground: Object3D;
  private readonly road: Object3D;
  private entities: EntityView | null = null;
  private clock = 0;

  constructor(factory: ModelFactory, tuning: Tuning) {
    this.factory = factory;
    this.tuning = tuning;
    // 空とフォグ（雪の昼。天候は product.md O1 で未決のため仮）
    const sky = 0xcdd7e3;
    this.scene.background = new Color(sky);
    this.scene.fog = new Fog(sky, tuning.scenery.fogNear, tuning.scenery.fogFar);
    this.scene.add(new HemisphereLight(0xe6eefa, 0xaab4c2, 2.0));
    const sun = new DirectionalLight(0xffffff, 1.6);
    sun.position.set(5, 10, 7);
    this.scene.add(sun);

    this.ground = factory.create('env.snow-ground');
    this.ground.scale.set(GROUND_SPAN, 1, GROUND_SPAN);
    this.ground.position.y = -0.02;
    this.road = factory.create('env.road');
    this.road.scale.set(tuning.sled.roadHalfWidth * 2, 1, GROUND_SPAN);
    this.scene.add(this.ground, this.road);

    this.scenery = new Scenery(factory, tuning);
    this.scene.add(...this.scenery.objects);
    this.sled = new SledView(factory, tuning);
    this.scene.add(...this.sled.objects, this.spray.object);

    this.follow = new FollowCamera(tuning);
    this.follow.camera.add(this.lines.object);
    this.scene.add(this.follow.camera);
  }

  /** 新しいプレイ（GameSim）に切り替える。配置物を作り直し、カメラを戻す */
  setSim(sim: GameSim): void {
    if (this.entities) {
      for (const o of this.entities.objects) {
        this.scene.remove(o);
        o.traverse((n) => {
          if ('dispose' in n && typeof n.dispose === 'function') (n.dispose as () => void)();
        });
      }
    }
    this.entities = new EntityView(this.factory, sim.entities, this.tuning);
    this.scene.add(...this.entities.objects);
    this.follow.reset(this.target(sim, 1));
    this.render(sim, 1, 0);
  }

  /** 調整値（フォグ）の変更を反映する */
  applyTuning(): void {
    if (this.scene.fog instanceof Fog) {
      this.scene.fog.near = this.tuning.scenery.fogNear;
      this.scene.fog.far = this.tuning.scenery.fogFar;
    }
  }

  setAspect(aspect: number): void {
    this.follow.setAspect(aspect);
  }

  /** sim のイベントを演出に渡す（文字表示と振動は ui 側） */
  handleEvents(
    sim: GameSim,
    events: readonly GameEvent[],
    trauma: (ev: GameEvent) => number,
  ): void {
    for (const ev of events) {
      this.entities?.handleEvent(ev, sim.sled.x);
      const amount = trauma(ev);
      if (amount > 0) this.follow.shake(amount);
    }
  }

  private target(sim: GameSim, alpha: number) {
    const { sled, prevSled } = sim;
    return {
      x: lerp(prevSled.x, sled.x, alpha),
      y: lerp(sim.prevY, sim.y, alpha),
      z: -lerp(prevSled.distance, sled.distance, alpha),
      vx: sled.vx,
      speed: sled.speed,
    };
  }

  /** 描画フレームごとに呼ぶ。frameDt は実時間（演出用） */
  render(sim: GameSim, alpha: number, frameDt: number): void {
    this.clock += frameDt;
    const tgt = this.target(sim, alpha);
    const distance = -tgt.z;
    const spin = lerp(sim.prevSpin, sim.spin, alpha);
    const boosting = sim.boosting;
    const speed = sim.sled.speed;

    this.ground.position.z = tgt.z - GROUND_SPAN / 2 + 40;
    this.road.position.z = this.ground.position.z;
    this.scenery.update(distance);
    this.entities?.update(distance, sim.time);
    this.sled.update({ x: tgt.x, y: tgt.y, z: tgt.z, vx: tgt.vx, spin });
    this.sled.flame.update(flameScale(speed, boosting, this.clock), boosting);
    this.spray.update(frameDt, sprayRate(speed, sim.airborne), tgt.x, tgt.z, tgt.vx, speed);
    this.follow.update(tgt, frameDt);
    const cam = this.follow.camera;
    this.lines.update(speedLineIntensity(speed, boosting), this.clock, cam.fov, cam.aspect);
  }
}
