import { Color, DirectionalLight, Fog, HemisphereLight, Scene } from 'three';
import type { Tuning } from '../../config/tuning.ts';
import type { GameEvent } from '../../sim/game/events.ts';
import type { GameSim } from '../../sim/game/GameSim.ts';
import { CoursePath } from '../../sim/stage/course.ts';
import type { StageDef } from '../../sim/stage/stageDef.ts';
import type { CameraTarget } from '../camera/cameraRig.ts';
import { FollowCamera } from '../camera/FollowCamera.ts';
import { flameScale, speedLineIntensity, sprayRate } from '../fx/intensity.ts';
import { SnowSpray } from '../fx/SnowSpray.ts';
import { SpeedLines } from '../fx/SpeedLines.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';
import { CourseGround } from './CourseGround.ts';
import { EntityView } from './EntityView.ts';
import { Scenery } from './Scenery.ts';
import { SledView } from './SledView.ts';

/** スタートの後ろと、ゴールの先に描く道の長さ（m） */
const PATH_BEFORE = 100;
const PATH_AFTER = 300;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** ステージのコースに沿った道筋を作る（011 design） */
export function createCoursePath(stage: StageDef, step: number): CoursePath {
  return new CoursePath(stage.course, -PATH_BEFORE, stage.length + PATH_AFTER, step);
}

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
  private entities: EntityView | null = null;
  private ground: CourseGround | null = null;
  private stage: StageDef | null = null;
  private path: CoursePath | null = null;
  private clock = 0;
  private readonly world = { x: 0, y: 0, z: 0 };
  private readonly floor = { x: 0, y: 0, z: 0 };
  private readonly rear = { x: 0, y: 0, z: 0 };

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

    this.scenery = new Scenery(factory, tuning);
    this.scene.add(...this.scenery.objects);
    this.sled = new SledView(factory, tuning);
    this.scene.add(...this.sled.objects, this.spray.object);

    this.follow = new FollowCamera(tuning);
    this.follow.camera.add(this.lines.object);
    this.scene.add(this.follow.camera);
  }

  /** ステージが変わったら、コースに沿った道と地面を作り直す */
  private useStage(stage: StageDef): CoursePath {
    if (this.stage === stage && this.path) return this.path;
    this.stage = stage;
    const path = createCoursePath(stage, this.tuning.course.pathStep);
    this.path = path;
    if (this.ground) {
      this.scene.remove(...this.ground.objects);
      this.ground.dispose();
    }
    this.ground = new CourseGround(this.factory, path, {
      roadHalfWidth: this.tuning.sled.roadHalfWidth,
      groundHalfWidth: this.tuning.course.groundHalfWidth,
      step: this.tuning.course.roadStep,
    });
    this.scene.add(...this.ground.objects);
    this.scenery.setPath(path);
    this.follow.setPath(path);
    return path;
  }

  /** 新しいプレイ（GameSim）に切り替える。配置物を作り直し、カメラを戻す */
  setSim(sim: GameSim): void {
    const path = this.useStage(sim.stage);
    if (this.entities) {
      for (const o of this.entities.objects) {
        this.scene.remove(o);
        o.traverse((n) => {
          if ('dispose' in n && typeof n.dispose === 'function') (n.dispose as () => void)();
        });
      }
    }
    this.entities = new EntityView(this.factory, sim.entities, this.tuning, path);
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

  /** 道に沿った座標でのカメラの追う先（003） */
  private target(sim: GameSim, alpha: number): CameraTarget {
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
    const path = this.useStage(sim.stage);
    this.clock += frameDt;
    const tgt = this.target(sim, alpha);
    const distance = -tgt.z;
    const spin = lerp(sim.prevSpin, sim.spin, alpha);
    const boosting = sim.boosting;
    const speed = sim.sled.speed;
    const here = path.sample(distance);

    this.scenery.update(distance);
    this.entities?.update(distance, sim.time);
    this.sled.update({
      world: path.toWorld(distance, tgt.x, tgt.y, this.world),
      ground: path.toWorld(distance, tgt.x, 0, this.floor),
      heading: here.heading,
      grade: here.grade,
      y: tgt.y,
      vx: tgt.vx,
      spin,
    });
    this.sled.flame.update(flameScale(speed, boosting, this.clock), boosting);
    const rear = path.toWorld(distance - 0.8, tgt.x, 0, this.rear);
    this.spray.update(frameDt, sprayRate(speed, sim.airborne), rear, here.heading, tgt.vx, speed);
    this.follow.update(tgt, frameDt);
    const cam = this.follow.camera;
    this.lines.update(speedLineIntensity(speed, boosting), this.clock, cam.fov, cam.aspect);
  }
}
