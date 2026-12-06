import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  MeshLambertMaterial,
  Scene,
  Vector2,
  Vector3,
  type Material,
  type WebGLRenderer,
} from 'three';
import type { Tuning, Vec3Tuple } from '../../config/tuning.ts';
import type { GameEvent } from '../../sim/game/events.ts';
import type { GameSim } from '../../sim/game/GameSim.ts';
import {
  bankAt,
  CoursePath,
  forkAt,
  forkSpreadAt,
  forkSpreadMax,
  liftAt,
} from '../../sim/stage/course.ts';
import type { StageDef } from '../../sim/stage/stageDef.ts';
import type { CameraTarget } from '../camera/cameraRig.ts';
import { FollowCamera } from '../camera/FollowCamera.ts';
import { goalCameraPose } from '../camera/goalCamera.ts';
import { flameThrust, speedLineIntensity, sprayRate } from '../fx/intensity.ts';
import { ScreenFx } from '../fx/ScreenFx.ts';
import {
  createScreenFxState,
  handleScreenFxEvent,
  resetScreenFx,
  screenFxLevels,
  stepScreenFx,
  surgeSustain,
  triggerCrash,
  triggerNearMiss,
} from '../fx/screenFxState.ts';
import { Afterimage } from '../fx/Afterimage.ts';
import { GoalFx } from '../fx/GoalFx.ts';
import { SnowSpray } from '../fx/SnowSpray.ts';
import { Sparks } from '../fx/Sparks.ts';
import { CarveSpray } from '../fx/CarveSpray.ts';
import { warmUpScene } from '../scene/warmUp.ts';
import { applyLook, sunDirection } from '../scene/look.ts';
import { DistantMountains, SkyDome } from '../scene/sky.ts';
import { DiamondDust } from '../fx/DiamondDust.ts';
import { LightLeak } from '../fx/LightLeak.ts';
import { RoadReliefSampler } from '../snow/relief.ts';
import { edgeGroundShift, roadReliefOf } from './CourseGround.ts';
import { carveRate } from '../fx/intensity.ts';
import { driftTarget, sledPitch, stepDrift, type DriftState } from './sledPose.ts';
import { goalMoodFor } from './riderPose.ts';
import { Wipe, type WipeRect } from './Wipe.ts';
import { NearSnow } from '../snow/NearSnow.ts';
import type { SnowTrackInput } from '../snow/snowField.ts';
import { SnowUniforms } from '../snow/snowCover.ts';
import { applySnowSurface } from '../snow/snowSurface.ts';
import { SpeedLines } from '../fx/SpeedLines.ts';
import type { ModelFactory } from '../models/ModelFactory.ts';
import { CourseGround } from './CourseGround.ts';
import { EntityView } from './EntityView.ts';
import { RivalView } from './RivalView.ts';
import { Scenery } from './Scenery.ts';
import { SledView } from './SledView.ts';
import { titleCameraPose } from './titleCamera.ts';
import { TitleRiders } from './TitleRiders.ts';

/** スタートの後ろと、ゴールの先に描く道の長さ（m） */
const PATH_BEFORE = 100;
const PATH_AFTER = 300;

/** 画面効果の消失点に使う、ソリの前方の距離（m） */
const VANISH_AHEAD = 60;
/** ソリの沈み込みを追う速さ（1/s。012 design「ソリの跡：動的圧雪」） */
const SINK_RATE = 12;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** 近くの路面の範囲にかかる分岐を探す、分岐の前後の距離（m） */
const FORK_LOOK = 200;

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
  /** タイトルの四つん這いの乗り手 4 人（007 REQ-FLOW-01） */
  private readonly titleRiders: TitleRiders;
  private titleMode = false;
  /** タイトルに入ってからの時間（s）。カメラワークに使う */
  private titleClock = 0;
  private readonly afterimage: Afterimage;
  private readonly goalFx: GoalFx;
  private readonly spray = new SnowSpray();
  private readonly lines = new SpeedLines();
  private readonly sparks = new Sparks();
  /** 雪の表現（012） */
  private readonly snow: SnowUniforms;
  private readonly near: NearSnow;
  private readonly carve = new CarveSpray();
  private readonly surfaces: { readonly road: Material; readonly ground: Material };
  private readonly carveOrigin = { x: 0, y: 0, z: 0 };
  /** 画面効果（REQ-FEEL-11, 12） */
  readonly screenFx: ScreenFx;
  private readonly hemi = new HemisphereLight(0xe6eefa, 0xaab4c2, 2.0);
  private readonly sun = new DirectionalLight(0xffffff, 1.6);
  /** 晴れた雪山の朝（012 REQ-SNOW-10〜13、ADR 0008） */
  private readonly sky = new SkyDome();
  private readonly mountains = new DistantMountains();
  private readonly dust: DiamondDust;
  private readonly leak: LightLeak;
  private readonly drawSize = new Vector2();
  private readonly fxState = createScreenFxState();
  private readonly vanish = new Vector3();
  private readonly vanishUv = { x: 0.5, y: 0.6 };
  private sim: GameSim | null = null;
  private entities: EntityView | null = null;
  private rivals: RivalView | null = null;
  private ground: CourseGround | null = null;
  private stage: StageDef | null = null;
  private path: CoursePath | null = null;
  /** 道路の雪の起伏（REQ-SNOW-09）。地面を作ると決まる */
  private relief: RoadReliefSampler | null = null;
  private clock = 0;
  /** ゴール後の演出経過時間（実時間、s。007 REQ-FLOW-04） */
  private goalClock = 0;
  private goalTriggered = false;
  /** シーンのシェーダーを準備し直す必要があるとき true（NFR-FEEL-02） */
  private needsWarmUp = true;
  /** ソリが押し固めた雪に沈む深さ（m。なめらかに追う） */
  private sink = 0;
  /** 急旋回の振り出し（002 REQ-SLED-22。描画だけの状態） */
  private readonly drift: DriftState = { amount: 0, velocity: 0 };
  /** 乗り手とソリを前から映す小窓（007 REQ-FLOW-11） */
  readonly wipe: Wipe;
  private bankKey = '';
  private readonly world = { x: 0, y: 0, z: 0 };
  private readonly floor = { x: 0, y: 0, z: 0 };
  private readonly rear = { x: 0, y: 0, z: 0 };
  /** 乗り手の頭の位置（ワイプが顔を追う） */
  private readonly headAt = new Vector3();
  /** 敵 NPC の雪の跡を NearSnow へ渡すための再利用配列（毎フレーム生成を避ける） */
  private readonly rivalTracks: { id: number; s: number; x: number; grounded: boolean }[] = [];

  constructor(factory: ModelFactory, tuning: Tuning, snow?: SnowUniforms) {
    this.factory = factory;
    this.tuning = tuning;
    this.snow = snow ?? new SnowUniforms(tuning.snow);
    this.surfaces = {
      // 雪の地面は柔らかい陰影にする（トゥーンの段を使わない。REQ-SNOW-02）
      road: applySnowSurface(new MeshLambertMaterial(), 'road', this.snow),
      ground: applySnowSurface(new MeshLambertMaterial(), 'field', this.snow),
    };
    this.near = new NearSnow(this.snow, tuning.snow, tuning.sled.roadHalfWidth);
    // 空とフォグ：晴れた雪山の朝。遠くの物は地平線の霞の色に溶ける（REQ-SNOW-10。ADR 0008）
    this.scene.background = new Color(tuning.light.skyHorizon);
    this.scene.fog = new Fog(
      tuning.light.skyHorizon,
      tuning.scenery.fogNear,
      tuning.scenery.fogFar,
    );
    this.dust = new DiamondDust(tuning.light);
    this.leak = new LightLeak(tuning.light);
    this.scene.add(this.sky.object, this.mountains.object, this.dust.object, this.leak.object);
    // 光：低い太陽の斜光と空の光（REQ-SNOW-08。ADR 0006）。色は朝（REQ-SNOW-11）
    this.scene.add(this.hemi, this.sun);
    this.applyLight();

    this.scenery = new Scenery(factory, tuning);
    this.scene.add(...this.scenery.objects);
    this.sled = new SledView(factory, tuning);
    this.titleRiders = new TitleRiders(factory, tuning.title, tuning.snow);
    this.scene.add(this.titleRiders.object);
    this.afterimage = new Afterimage(factory, tuning.vfx);
    this.goalFx = new GoalFx(tuning.goal);
    this.scene.add(
      ...this.sled.objects,
      this.afterimage.object,
      this.goalFx.object,
      this.spray.object,
      this.sparks.object,
      this.near.object,
      this.carve.object,
    );
    this.screenFx = new ScreenFx(tuning.vfx, tuning.render.antialias ? 4 : 0);
    // ワイプには、ソリの周りと空・山・光だけを描く。光源の数を本編と同じにして、同じシェーダーを使う
    this.wipe = new Wipe(tuning.wipe);
    Wipe.include(
      this.hemi,
      this.sun,
      this.sky.object,
      this.mountains.object,
      ...this.sled.objects,
      this.spray.object,
      this.sparks.object,
      this.near.object,
      this.carve.object,
    );

    this.follow = new FollowCamera(tuning);
    this.follow.camera.add(this.lines.object);
    this.scene.add(this.follow.camera);
  }

  /** ステージが変わったら、コースに沿った道と地面を作り直す */
  private useStage(stage: StageDef): CoursePath {
    if (this.stage === stage && this.path) return this.path;
    // 難易度が違うだけ（コースと長さが同じ）なら、道と地面を作り直さない（007 REQ-FLOW-12）
    if (this.path && this.stage?.course === stage.course && this.stage.length === stage.length) {
      this.stage = stage;
      return this.path;
    }
    this.stage = stage;
    const path = createCoursePath(stage, this.tuning.course.pathStep);
    this.path = path;
    this.buildGround(path);
    // 道の端の背景（電柱など）は、バンクで上下する道の外の地面に合わせる（011 REQ-COURSE-10）
    const roll = this.rollOf(path);
    const half = this.tuning.sled.roadHalfWidth;
    // 陸橋・立体交差では、土手より外の背景を周りの地面の高さに置く（REQ-COURSE-11）。
    // 道の分岐では、道の端が広がった所を基準にする（REQ-COURSE-12）
    const lift = path.course.lifts ? (s: number) => liftAt(path.course, s) : undefined;
    const spread = (s: number) => forkSpreadAt(path.course, s, half);
    this.scenery.setPath(path, {
      shift: (s, x) => edgeGroundShift(s, x, half + spread(s), this.tuning.snow, roll, lift),
      surface: roadReliefOf(this.tuning.snow, roll),
    });
    this.follow.setPath(path);
    return path;
  }

  /** カーブのバンクの横の傾き（m/m。011 REQ-COURSE-10） */
  private rollOf(path: CoursePath): (s: number) => number {
    return (s) => bankAt(path.course, s, this.tuning.course);
  }

  /** コースに沿った道路と、土手のある雪の地面を作る（011、012 REQ-SNOW-05） */
  private currentBankKey(): string {
    const t = this.tuning.snow;
    return [
      t.bankHeight,
      t.bankCrest,
      t.bankWidth,
      t.fieldHeight,
      t.bankJitter,
      t.roadRelief,
      t.roadReliefTilt,
      t.reliefLength,
      t.fieldRelief,
      t.fieldReliefLength,
      this.tuning.scenery.streetRate,
      this.tuning.scenery.streetWidth,
      this.tuning.scenery.streetLength,
      this.tuning.course.bankGain,
      this.tuning.course.maxBank,
    ].join();
  }

  private buildGround(path: CoursePath): void {
    this.bankKey = this.currentBankKey();
    // 道路の雪の起伏（REQ-SNOW-09）。遠くの道路の行と同じ所の値を直線でつなぐ
    const roll = this.rollOf(path);
    this.relief = new RoadReliefSampler(
      this.tuning.snow,
      path.from,
      this.tuning.course.roadStep,
      roll,
    );
    if (this.ground) {
      this.scene.remove(...this.ground.objects);
      this.ground.dispose();
    }
    this.ground = new CourseGround(
      this.factory,
      path,
      {
        roadHalfWidth: this.tuning.sled.roadHalfWidth,
        groundHalfWidth: this.tuning.course.groundHalfWidth,
        step: this.tuning.course.roadStep,
        bank: this.tuning.snow,
        // 交差点と横道（004 REQ-STAGE-09）
        town: this.tuning.scenery,
        // カーブのバンク（011 REQ-COURSE-10）
        roll,
      },
      this.surfaces,
    );
    this.scene.add(...this.ground.objects);
    this.needsWarmUp = true;
  }

  /** 新しいプレイ（GameSim）に切り替える。配置物を作り直し、カメラを戻す */
  /** タイトルでは四つん這いの乗り手 4 人を出し、ソリ（プレイヤーとライバル）を隠す（007 REQ-FLOW-01） */
  setTitleMode(on: boolean): void {
    if (on && !this.titleMode) this.titleClock = 0;
    this.titleMode = on;
    this.titleRiders.setVisible(on);
    this.sled.setVisible(!on);
  }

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
    this.entities = new EntityView(this.factory, sim.entities, this.tuning, path, this.relief);
    this.scene.add(...this.entities.objects);
    if (this.rivals) {
      for (const o of this.rivals.objects) this.scene.remove(o);
    }
    this.rivals =
      sim.rivals.length > 0 ? new RivalView(this.factory, sim.rivals, this.tuning) : null;
    if (this.rivals) this.scene.add(...this.rivals.objects);
    this.needsWarmUp = true;
    this.sim = sim;
    resetScreenFx(this.fxState);
    this.afterimage.clear();
    this.goalFx.clear();
    this.goalClock = 0;
    this.goalTriggered = false;
    this.applyLight();
    this.sparks.clear();
    this.near.clear();
    this.sink = 0;
    this.carve.clear();
    this.drift.amount = 0;
    this.drift.velocity = 0;
    this.sled.rider.reset();
    this.wipe.reset();
    this.follow.reset(this.target(sim, 1));
    this.render(sim, 1, 0);
  }

  /** 調整値（フォグ、雪）の変更を反映する。土手の形が変わったら地面を作り直す */
  /** 太陽の向きと強さ、空の光の強さ（REQ-SNOW-08） */
  private applyLight(): void {
    const l = this.tuning.light;
    const d = sunDirection(l.sunElevation, l.sunAzimuth);
    this.sun.position.set(d.x * 50, d.y * 50, d.z * 50);
    this.sun.intensity = l.sunIntensity;
    this.sun.color.setHex(l.sunColor);
    this.hemi.intensity = l.hemiIntensity;
    this.hemi.color.setHex(l.skyLight);
    this.hemi.groundColor.setHex(l.groundLight);
    // 空・雪山・細氷・光のにじみ（REQ-SNOW-10〜13）。背景とフォグは地平線の霞の色
    this.sky.apply(l);
    this.mountains.apply(l);
    this.dust.apply(l);
    this.leak.apply(l);
    if (this.scene.background instanceof Color) this.scene.background.setHex(l.skyHorizon);
    if (this.scene.fog instanceof Fog) this.scene.fog.color.setHex(l.skyHorizon);
  }

  applyTuning(): void {
    this.applyLight();
    this.snow.sync();
    this.near.sync();
    if (this.path && this.currentBankKey() !== this.bankKey) this.buildGround(this.path);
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
      handleScreenFxEvent(this.fxState, ev, sim.entities, sim.sled.x, this.tuning.vfx);
      if (ev.type === 'nearMiss') this.afterimage.trigger(this.tuning.vfx.nearMissDuration);
      if (ev.type === 'scrape') this.scrape(sim, ev.side);
      this.riderReact(sim, ev);
      // ニアミスの後のひと伸び：視野角を一気に広げる（REQ-FEEL-14）
      if (ev.type === 'surge') this.follow.kickFov(this.tuning.feel.surgeFovKick);
      const amount = trauma(ev);
      if (amount > 0) this.follow.shake(amount);
    }
  }

  /** 出来事による乗り手の反動（REQ-SLED-25） */
  private riderReact(sim: GameSim, ev: GameEvent): void {
    const rider = this.sled.rider;
    switch (ev.type) {
      case 'crash':
        rider.kick({ kind: 'crash' });
        break;
      case 'land':
        rider.kick({ kind: 'land' });
        break;
      case 'jump':
      case 'hop':
        rider.kick({ kind: 'jump' });
        break;
      case 'nearMiss': {
        const e = sim.entities[ev.entityId];
        const side = ev.side ?? (e ? e.x - sim.sled.x : 0);
        rider.kick({ kind: 'nearMiss', side });
        break;
      }
      default:
        break;
    }
  }

  /** 道路の雪の起伏（m） */
  private reliefAt(s: number, x: number): number {
    return this.relief ? this.relief.at(s, x) : 0;
  }

  /** 道の端の火花（REQ-FEEL-13） */
  private scrape(sim: GameSim, side: -1 | 1): void {
    if (!this.path) return;
    const d = sim.sled.distance;
    const x = sim.sled.x + side * this.tuning.sled.halfWidth;
    const origin = this.path.toWorld(d, x, sim.y + this.reliefAt(d, x), this.rear);
    const { heading } = this.path.sample(d);
    this.sparks.burst(this.tuning.vfx.sparkCount, origin, heading, side, sim.sled.speed);
  }

  /** 開発ビルドで見た目を確かめるため、画面効果だけを出す */
  previewScreenFx(kind: 'nearMiss' | 'crash' | 'scrape', side: -1 | 1 = 1): void {
    if (kind === 'nearMiss') {
      triggerNearMiss(this.fxState, side, this.tuning.vfx);
      this.afterimage.trigger(this.tuning.vfx.nearMissDuration);
      this.sled.rider.kick({ kind: 'nearMiss', side });
    } else if (kind === 'crash') triggerCrash(this.fxState, this.tuning.vfx);
    else if (this.sim) this.scrape(this.sim, side);
  }

  /**
   * 演出が初めて出たときに止まらないよう、シーンのすべての見た目（隠れているものも含む）の
   * シェーダーを、画面と画面効果のターゲットの両方の描き先で準備する（NFR-FEEL-02）
   */
  warmUp(renderer: WebGLRenderer): void {
    applyLook(renderer, this.tuning.light);
    this.screenFx.warmUp(renderer);
    warmUpScene(renderer, this.scene, this.follow.camera, [this.screenFx.target, null]);
    this.needsWarmUp = false;
  }

  /** シーンを画面へ描く。画面効果が出ている間だけ後処理を通す（NFR-FEEL-02） */
  draw(renderer: WebGLRenderer): void {
    // 道や配置物を作り直したら、描く前に準備し直す（プレイ中には起きない）
    if (this.needsWarmUp) this.warmUp(renderer);
    // ACES と露出（REQ-SNOW-08）。調整値の変更もここで反映する
    applyLook(renderer, this.tuning.light);
    // 空と雪山はカメラと一緒に動かす。細氷と光のにじみは、最終のカメラで決める（REQ-SNOW-10〜13）
    const cam = this.follow.camera;
    cam.updateMatrixWorld();
    this.sky.follow(cam);
    this.mountains.follow(cam);
    renderer.getSize(this.drawSize);
    this.dust.update(cam, this.drawSize.y, renderer.getPixelRatio(), this.clock);
    this.leak.update(cam);
    const levels = screenFxLevels(this.fxState, this.tuning.vfx);
    this.screenFx.render(renderer, this.scene, this.follow.camera, {
      levels,
      side: this.fxState.side,
      center: this.vanishUv,
      time: this.clock,
    });
    // ワイプは画面効果を通さず、画面の上に描く（REQ-FLOW-11）
    this.wipe.draw(renderer, this.scene, this.drawSize.x, this.drawSize.y);
  }

  /** ワイプを描く範囲（キャンバスの左上からの CSS px）。null なら描かない（REQ-FLOW-11） */
  setWipe(rect: WipeRect | null): void {
    this.wipe.setRect(rect);
  }

  /** 道に沿った座標でのカメラの追う先（003） */
  private target(sim: GameSim, alpha: number): CameraTarget {
    const { sled, prevSled } = sim;
    const x = lerp(prevSled.x, sled.x, alpha);
    const spread = this.path
      ? forkSpreadAt(
          this.path.course,
          lerp(prevSled.distance, sled.distance, alpha),
          this.tuning.sled.roadHalfWidth,
        )
      : 0;
    return {
      x,
      // 道の分岐で、道が広がって動いた分（011 REQ-COURSE-12）
      shift: Math.min(Math.max(x, -spread), spread),
      y: lerp(sim.prevY, sim.y, alpha),
      z: -lerp(prevSled.distance, sled.distance, alpha),
      vx: sled.vx,
      speed: sled.speed,
      // カメラもバンクに合わせて少し傾ける（011 REQ-COURSE-10）
      bank: this.path
        ? Math.atan(
            bankAt(
              this.path.course,
              lerp(prevSled.distance, sled.distance, alpha),
              this.tuning.course,
            ),
          ) * this.tuning.course.cameraBankRatio
        : 0,
    };
  }

  /**
   * ソリの近くの道の分岐を、雪のシェーダーに渡す（011 REQ-COURSE-12）。
   * 近くの路面をずらす、ソリの所の量（m）を返す
   */
  private useFork(path: CoursePath, distance: number, x: number): number {
    const half = this.tuning.sled.roadHalfWidth;
    const k = forkAt(path.course, distance);
    const side = x >= 0 ? 1 : -1;
    this.snow.uNearSide.value = side;
    if (!k) {
      // 近くの路面の範囲にかかる分岐も渡す（前後とも分岐の外では 0 になる）
      const near = path.course.forks?.find(
        (f) => distance > f.from - FORK_LOOK && distance < f.to + FORK_LOOK,
      );
      if (!near) {
        this.snow.uFork.value.set(0, 1, 1, 0);
        return 0;
      }
      this.snow.uFork.value.set(near.from, near.to, near.approach, forkSpreadMax(near, half));
      return 0;
    }
    this.snow.uFork.value.set(k.from, k.to, k.approach, forkSpreadMax(k, half));
    return side * forkSpreadAt(path.course, distance, half);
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
    // 近くの路面とソリの溝（012）。ソリは自分が押し固めた雪に沈んで見える（REQ-SNOW-03）。
    // 道の分岐では、ソリのいる側の道に合わせてずらす（011 REQ-COURSE-12。ずらし量は NearSnow が行ごとに持つ）
    this.useFork(path, distance, tgt.x);
    // 動的圧雪の有効範囲内（後方 18m 〜 前方約 104m）にいる敵 NPC のソリも雪に跡を刻む（013 REQ-RIVAL-07）
    const fieldLen = this.tuning.snow.fieldRows * this.tuning.snow.fieldCellS;
    const minTrackS = distance - 18;
    const maxTrackS = distance + Math.max(this.tuning.snow.nearAhead, fieldLen - 18);
    let trackCount = 0;
    for (const r of sim.rivals) {
      const rs = lerp(r.prevDistance, r.distance, alpha);
      if (rs < minTrackS || rs > maxTrackS) continue;
      const rx = lerp(r.prevX, r.x, alpha);
      const ry = lerp(r.prevY, r.y, alpha);
      let slot = this.rivalTracks[trackCount];
      if (!slot) {
        slot = { id: r.id, s: rs, x: rx, grounded: ry <= 0.05 };
        this.rivalTracks.push(slot);
      } else {
        slot.id = r.id;
        slot.s = rs;
        slot.x = rx;
        slot.grounded = ry <= 0.05;
      }
      trackCount += 1;
    }
    this.rivalTracks.length = trackCount;
    // タイトルの 4 人とソリの、雪に埋もれた所を押し固める（007 REQ-FLOW-01）
    this.near.setImprints(this.titleMode ? this.titleRiders.placedImprints(distance) : null);
    this.near.update(
      path,
      distance,
      tgt.x,
      !sim.airborne,
      frameDt,
      this.relief,
      this.rivalTracks as readonly SnowTrackInput[],
    );
    this.rivals?.update(sim.rivals, distance, alpha, frameDt, path, this.relief, this.near);
    if (this.titleMode) {
      for (const o of this.rivals?.objects ?? []) o.visible = false;
      this.titleRiders.update(path, distance, (s, x) => this.reliefAt(s, x), frameDt);
    }
    const sinkTo = this.near.depthUnder(distance, tgt.x);
    this.sink += (sinkTo - this.sink) * Math.min(1, SINK_RATE * frameDt);
    const hereRelief = this.reliefAt(distance, tgt.x) - this.sink;
    // 急旋回で後ろを振り出し、終わると少しゆり戻す（002 REQ-SLED-22）
    const sharp = sim.sled.dashTime > 0 && !sim.airborne;
    const sledT = this.tuning.sled;
    stepDrift(
      this.drift,
      driftTarget(tgt.vx, sharp, sledT.dashMaxLateralSpeed),
      frameDt,
      this.tuning.sledView,
    );
    // 道路の雪のうねりの傾きも足す（ソリの先が雪に刺さらないように）
    const grade =
      here.grade + (this.reliefAt(distance + 0.5, tgt.x) - this.reliefAt(distance - 0.5, tgt.x));
    const tilt = this.relief ? this.relief.tilt(distance) : 0;
    this.sled.update({
      // 道路の雪の起伏に合わせて描く（REQ-SNOW-09。sim の高さは変えない）
      world: path.toWorld(distance, tgt.x, tgt.y + hereRelief, this.world),
      ground: path.toWorld(distance, tgt.x, hereRelief, this.floor),
      heading: here.heading,
      grade,
      y: tgt.y,
      vx: tgt.vx,
      spin,
      tilt,
      drift: this.drift.amount,
    });
    const sledBody = this.sled.objects[0];
    if (sledBody) this.afterimage.update(sledBody, frameDt);
    // 乗り手の姿勢（REQ-SLED-24〜27）
    this.sled.rider.update(
      {
        vx: tgt.vx,
        maxVx: sledT.maxLateralSpeed,
        sharp: sharp ? sim.sled.dashDir : 0,
        boosting,
        airborne: sim.airborne,
        finished: sim.finished,
        finishPlace: sim.place(),
        totalRacers: sim.rivals.length + 1,
        speedRatio: speed / Math.max(sledT.cruiseSpeed, 1),
      },
      frameDt,
    );
    // ゴール演出：紙吹雪バーストと 1 位祝福の太陽ブースト（007 REQ-FLOW-04）
    if (sim.finished && !this.titleMode) {
      if (!this.goalTriggered) {
        this.goalTriggered = true;
        this.goalClock = 0;
        const mood = goalMoodFor(sim.place(), sim.rivals.length + 1);
        this.goalFx.trigger(mood, this.world, here.heading);
        if (mood === 'win') {
          this.sun.intensity = this.tuning.light.sunIntensity * this.tuning.goal.winSunScale;
        }
      } else {
        this.goalClock += frameDt;
      }
      this.goalFx.update(frameDt, this.world, here.heading);
    }
    this.sled.flame.update(flameThrust(speed), boosting, frameDt);
    // ワイプのカメラはソリの前に付いて、坂・起伏・バンクに合わせて傾き、乗り手の顔を追う（REQ-FLOW-11）
    this.wipe.update(
      this.sled.objects[0]?.position ?? this.world,
      { heading: here.heading, pitch: sledPitch(grade), bank: Math.atan(tilt) },
      this.sled.rider.headPosition(this.headAt),
      frameDt,
    );
    const rear = path.toWorld(
      distance - 0.8,
      tgt.x,
      this.reliefAt(distance - 0.8, tgt.x),
      this.rear,
    );
    this.spray.update(frameDt, sprayRate(speed, sim.airborne), rear, here.heading, tgt.vx, speed);
    this.sparks.update(frameDt);
    // 曲がるときの雪煙（012）
    const st = this.tuning.snow;
    // 急旋回の振り出しの分、雪煙を増やす（002 REQ-SLED-22）
    const carve =
      carveRate(tgt.vx, sledT.maxLateralSpeed, sim.airborne, st.carveMinRatio) *
      (1 + 1.5 * Math.min(Math.abs(this.drift.amount), 1));
    const carveAt = path.toWorld(
      distance - 0.6,
      tgt.x,
      this.reliefAt(distance - 0.6, tgt.x),
      this.carveOrigin,
    );
    this.carve.update(
      frameDt,
      carve,
      st.carveMaxRate,
      carveAt,
      here.heading,
      tgt.vx,
      speed,
      st.runnerOffset,
    );
    this.follow.update(tgt, frameDt);
    const cam = this.follow.camera;
    // タイトルでは、四つん這いの乗り手 4 人を撮り方を切り替えながら映す（007 REQ-FLOW-01）
    if (this.titleMode) {
      this.titleClock += frameDt;
      const pose = titleCameraPose(this.tuning.title.shots, this.titleClock);
      const at = (p: Vec3Tuple): { x: number; y: number; z: number } =>
        path.toWorld(
          distance + p[0],
          p[1],
          p[2] + this.reliefAt(distance + p[0], p[1]),
          this.world,
        );
      const eye = at(pose.eye);
      cam.position.set(eye.x, eye.y, eye.z);
      const look = at(pose.look);
      cam.up.set(0, 1, 0);
      cam.lookAt(look.x, look.y, look.z);
      if (Math.abs(cam.fov - pose.fov) > 0.01) {
        cam.fov = pose.fov;
        cam.updateProjectionMatrix();
      }
    } else if (sim.finished) {
      // ゴール専用カメラワーク：後方追従からソリ斜め前のヒーローアングルへ回り込む（007 REQ-FLOW-04）
      const pose = goalCameraPose(
        this.goalClock,
        sim.place(),
        sim.rivals.length + 1,
        this.tuning.camera.fov,
        this.tuning.goal,
      );
      const eye = path.toWorld(
        distance + pose.eye[0],
        tgt.x + pose.eye[1],
        tgt.y + hereRelief + pose.eye[2],
        this.world,
      );
      cam.position.set(eye.x, eye.y, eye.z);
      const look = path.toWorld(
        distance + pose.look[0],
        tgt.x + pose.look[1],
        tgt.y + hereRelief + pose.look[2],
        this.floor,
      );
      cam.up.set(0, 1, 0);
      cam.lookAt(look.x, look.y, look.z);
      if (Math.abs(cam.fov - pose.fov) > 0.01) {
        cam.fov = pose.fov;
        cam.updateProjectionMatrix();
      }
    }
    this.lines.update(
      speedLineIntensity(speed, boosting || sim.surging),
      this.clock,
      cam.fov,
      cam.aspect,
    );

    // 画面効果の時間（実時間）と消失点
    stepScreenFx(
      this.fxState,
      frameDt,
      this.tuning.vfx,
      surgeSustain(sim, this.tuning.feel.surgeSpeed),
    );
    if (screenFxLevels(this.fxState, this.tuning.vfx).active) {
      const ahead = path.toWorld(distance + VANISH_AHEAD, 0, 0, this.world);
      this.vanish.set(ahead.x, ahead.y, ahead.z);
      cam.updateMatrixWorld();
      this.vanish.project(cam);
      this.vanishUv.x = Math.min(Math.max(this.vanish.x * 0.5 + 0.5, 0), 1);
      this.vanishUv.y = Math.min(Math.max(this.vanish.y * 0.5 + 0.5, 0), 1);
    }
  }
}
