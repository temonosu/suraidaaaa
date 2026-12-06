import type { FeelTuning, SledTuning, Tuning } from '../../config/tuning.ts';
import { sweptOverlaps, sweptTouchesCircle } from '../collision/collide.ts';
import { computePlace, createRivals, stepRival, type RivalState } from '../rival/rival.ts';
import {
  addComboScore,
  breakCombo,
  createScoreState,
  tickCombo,
  trickBase,
  trickTurns,
  type ScoreState,
} from '../scoring/scoring.ts';
import {
  applyCrash,
  forkBounds,
  roadBounds,
  stepSled,
  type LateralBounds,
} from '../sled/sledPhysics.ts';
import { copySledState, createSledState, type SledState } from '../sled/sledState.ts';
import type { Entity } from '../stage/entity.ts';
import { footprint, type Footprint } from '../stage/footprint.ts';
import { cruiseFactor, curvatureAt, forkSpreadAt, gradeAt } from '../stage/course.ts';
import { generateStage } from '../stage/generateStage.ts';
import { segmentAt, type StageDef } from '../stage/stageDef.ts';
import { NO_INPUT, type InputFrame } from '../types.ts';
import type { GameEvent } from './events.ts';

/** minGap の印：重なっている間に一度でも空中にいた（ニアミスの対象外） */
const AIRBORNE_PASS = -1;

const smoothstep = (x: number): number => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * ニアミススローの滑らかな入り・抜けカーブ（REQ-FEEL-02）。
 * 進行度 u = 1 - remaining / slowDuration（0..1）に対し、
 * 最初の slowRampIn で 1 → slowScale へ滑らかに減速し、中盤で slowScale を保ち、
 * slowRampOutStart から 1 へ滑らかに復帰する。
 */
export function slowTimeScale(
  remaining: number,
  feel: Pick<FeelTuning, 'slowDuration' | 'slowScale' | 'slowRampIn' | 'slowRampOutStart'>,
): number {
  const duration = feel.slowDuration;
  if (remaining <= 0 || duration <= 0) return 1;
  const u = Math.min(Math.max(1 - remaining / duration, 0), 1);
  const rampIn = Math.max(feel.slowRampIn, 1e-6);
  const rampOutStart = Math.min(Math.max(feel.slowRampOutStart, rampIn), 1 - 1e-6);
  let depth: number;
  if (u < rampIn) {
    depth = smoothstep(u / rampIn);
  } else if (u > rampOutStart) {
    depth = 1 - smoothstep((u - rampOutStart) / (1 - rampOutStart));
  } else {
    depth = 1;
  }
  return 1 - (1 - feel.slowScale) * depth;
}

/**
 * 障害物（または敵 NPC）にぶつかる手前で、衝突を避け切れるだけの十分な横入力が入っているかを判定する（REQ-FEEL-01）。
 * 目標横位置が衝突幅の外へ出ており、現在の横速度・加減速性能で残り到達時間内に衝突幅の外へ抜けられるなら true。
 */
export function canClearBeforeHit(
  sled: Pick<SledState, 'x' | 'vx' | 'targetX' | 'dashTime' | 'dashDir'>,
  obstacleX: number,
  hitW: number,
  frontGap: number,
  closingSpeed: number,
  st: Pick<SledTuning, 'maxLateralSpeed' | 'lateralAccel' | 'dashMaxLateralSpeed' | 'sharpAccel'>,
): boolean {
  if (Math.abs(sled.targetX - obstacleX) < hitW) return false;
  if (Math.abs(sled.x - obstacleX) >= hitW) return true;
  if (frontGap <= 0) return false;

  const dir: -1 | 1 = sled.targetX >= obstacleX ? 1 : -1;
  const needDx = hitW - (sled.x - obstacleX) * dir;
  if (needDx <= 0) return true;

  const tRemain = frontGap / Math.max(closingSpeed, 1);
  const vCur = Math.max(0, sled.vx * dir);
  const isSharp = sled.dashTime > 0 && sled.dashDir === dir;
  const vMax = isSharp ? st.dashMaxLateralSpeed : st.maxLateralSpeed;
  const acc = isSharp ? st.sharpAccel : st.lateralAccel;
  const tAcc = Math.min(tRemain, Math.max(0, vMax - vCur) / Math.max(acc, 1e-3));
  const reachDx = vCur * tAcc + 0.5 * acc * tAcc * tAcc + vMax * (tRemain - tAcc);
  return reachDx >= needDx;
}

/**
 * 1プレイ分の状態と、固定ステップの更新（005 / 006 / 007 design）。
 * 純粋なロジックだけで、描画や DOM には依存しない。
 */
export class GameSim {
  readonly stage: StageDef;
  readonly entities: Entity[];
  readonly sled: SledState;
  /** 前のステップのソリ（描画の補間用） */
  readonly prevSled: SledState;
  /** プレイ開始からの時間（s、スローを反映したゲーム内の時間） */
  time = 0;
  /** step ごとに溜まる。描画側が読んだら clear する */
  readonly events: GameEvent[] = [];
  readonly score: ScoreState = createScoreState();
  /** ソリが動ける横位置の範囲（道の分岐では、いる側の道。011 REQ-COURSE-12） */
  bounds: LateralBounds;

  // 縦の運動とトリック（REQ-FEEL-06, 07）
  y = 0;
  prevY = 0;
  vy = 0;
  airborne = false;
  spin = 0;
  prevSpin = 0;
  spinDir: -1 | 1 = 1;
  /** 坂の頂上で浮いている（REQ-COURSE-09）。フリックするまで回らない */
  hop = false;
  /** 浮いている間にフリックした */
  spinning = false;

  // ブースト（REQ-FEEL-04, 05）
  boostGauge = 0;
  boostTime = 0;

  // スロー（REQ-FEEL-02）
  timeScale = 1;
  slowTimer = 0;
  slowCooldown = 0;

  // ニアミスの後のひと伸び（REQ-FEEL-14）
  /** ひと伸びまでの残り時間（実時間、s）。0 なら待っていない */
  surgeTimer = 0;
  /** ひと伸びで上乗せして、まだ残っている速度（m/s） */
  surgeSpeed = 0;
  /** ひと伸びを保つ残り時間（実時間、s） */
  surgeHold = 0;

  // 道の端への押し込み（REQ-FEEL-13）
  pushSide: -1 | 0 | 1 = 0;
  pushAmount = 0;
  scrapeCooldown = 0;

  // ゴール（REQ-FLOW-04）
  finished = false;
  finishTime = 0;

  // 敵 NPC（013 REQ-RIVAL-01〜06）
  readonly rivals: RivalState[];
  /** ゴール確定時の最終順位（1..rivals.length + 1） */
  finishPlace = 1;

  private readonly t: Tuning;
  private readonly footprints: Footprint[];
  private readonly maxHalfD: number;
  /** 判定を始める添字（REQ-OBS-06）。これより前は、すべてソリの後ろへ抜けた */
  private cursor = 0;

  constructor(stage: StageDef, tuning: Tuning, entities?: Entity[]) {
    this.stage = stage;
    this.t = tuning;
    this.entities = entities ?? generateStage(stage, tuning).entities;
    this.footprints = this.entities.map((e) => footprint(e.asset, e.rotY));
    this.maxHalfD = this.footprints.reduce((m, f) => Math.max(m, f.halfD), 0);
    this.sled = createSledState(tuning.sled);
    this.prevSled = createSledState(tuning.sled);
    this.bounds = roadBounds(tuning.sled);
    this.rivals = createRivals(stage, tuning.sled, tuning.rival);
  }

  /** プレイヤーの現在順位（1..rivals.length + 1。REQ-RIVAL-06） */
  place(): number {
    if (this.finished) return this.finishPlace;
    return computePlace(this.sled.distance, false, 0, this.rivals);
  }

  get boosting(): boolean {
    return this.boostTime > 0;
  }

  /** ソリの位置の勾配（011。正なら上り） */
  grade(): number {
    return gradeAt(this.stage.course, this.sled.distance);
  }

  /** ソリがいる区間の巡航速度（REQ-STAGE-03）。坂（REQ-COURSE-03）とブーストを反映する */
  cruiseSpeed(): number {
    const base =
      segmentAt(this.stage, this.sled.distance).cruiseSpeed *
      cruiseFactor(this.grade(), this.t.course);
    return this.boosting ? base * this.t.feel.boostCruiseMultiplier : base;
  }

  /** ニアミスの後のひと伸びで、速度を上乗せしている間（REQ-FEEL-14） */
  get surging(): boolean {
    return this.surgeSpeed > 0;
  }

  /** 1 固定ステップ進める（006 design「1ステップの処理順」） */
  step(rawInput: InputFrame, dt: number): void {
    const { feel } = this.t;
    const input = this.finished ? NO_INPUT : rawInput;

    // 1. スロー。タイマーは実時間で減らし、入り・抜けを滑らかに補間する（REQ-FEEL-02）
    const simDt = dt * this.timeScale;
    if (this.slowTimer > 0) {
      this.slowTimer -= dt;
      if (this.slowTimer <= 0) {
        this.slowTimer = 0;
        this.timeScale = 1;
        this.slowCooldown = feel.slowCooldown;
      } else {
        this.timeScale = slowTimeScale(this.slowTimer, feel);
      }
    } else if (this.slowCooldown > 0) {
      this.slowCooldown = Math.max(this.slowCooldown - dt, 0);
    }
    this.time += simDt;

    // 2. 空中のフリックで回転の向きを変える
    if (this.airborne && input.flick !== 0) {
      this.spinDir = input.flick;
      this.spinning = true;
    }

    // 横の範囲。道の分岐では、ソリのいる側の道（011 REQ-COURSE-12）
    const st = this.t.sled;
    const side: -1 | 1 = this.sled.x >= 0 ? 1 : -1;
    const spread0 = forkSpreadAt(this.stage.course, this.sled.distance, st.roadHalfWidth);
    this.bounds = spread0 === 0 ? roadBounds(st) : forkBounds(st, spread0, side);

    // 道の端より先への操作を溜める（REQ-FEEL-13）
    if (this.scrapeCooldown > 0) this.scrapeCooldown = Math.max(this.scrapeCooldown - dt, 0);
    this.accumulatePush(input);

    // 3. ソリ
    copySledState(this.sled, this.prevSled);
    this.prevY = this.y;
    this.prevSpin = this.spin;
    const grade = this.grade();
    stepSled(this.sled, input, simDt, st, { cruiseSpeed: this.cruiseSpeed() }, this.bounds);
    // 急旋回が始まった、または向きが変わった（REQ-SLED-20）
    const { dashDir } = this.sled;
    if (dashDir !== 0 && (this.prevSled.dashTime <= 0 || this.prevSled.dashDir !== dashDir)) {
      this.events.push({ type: 'sharpTurn', dir: dashDir });
    }
    this.followFork(side, spread0);
    // 坂を下る・上る直接の加減速。上りでは最低速度を下回らない（REQ-COURSE-03）
    if (grade !== 0) {
      const before = this.sled.speed;
      const next = before - this.t.course.slopeAccel * grade * simDt;
      this.sled.speed = grade > 0 ? Math.max(next, Math.min(this.t.sled.minSpeed, before)) : next;
    }

    this.checkScrape();

    // 4. 縦の運動。坂の頂上で、遠心力が重力に勝つと浮く（REQ-COURSE-09）
    if (!this.airborne) this.checkHop();
    if (this.airborne) this.stepAir(simDt);

    // 5, 6. 当たり判定とニアミス
    this.collide();

    // 6b. 敵 NPC の更新・接触・直前回避ニアミス（013）
    this.stepRivals(simDt, dt);

    // 7. ブーストゲージ
    this.stepBoost(simDt);

    // 8. コンボの継続時間
    tickCombo(this.score, simDt);

    // 9. ニアミスの後のひと伸び
    this.stepSurge(dt, simDt);
  }

  /** ニアミスの画面効果が終わったら一瞬だけ加速し、上乗せ分を短い時間で戻す（REQ-FEEL-14） */
  private stepSurge(dt: number, simDt: number): void {
    const { feel } = this.t;
    if (this.surgeTimer > 0) {
      this.surgeTimer -= dt;
      if (this.surgeTimer <= 0) {
        this.surgeTimer = 0;
        if (!this.finished) {
          // 徐々にではなく、このステップで一気に上乗せする
          const add = Math.max(feel.surgeSpeed - this.surgeSpeed, 0);
          this.sled.speed += add;
          this.surgeSpeed += add;
          this.surgeHold = feel.surgeHold;
          this.events.push({ type: 'surge' });
          return;
        }
      }
    }
    if (this.surgeSpeed > 0) {
      // 巡航速度へ戻る動き（stepSled）が、このステップで上乗せの一部をすでに減らしている
      this.surgeSpeed *= Math.exp(-simDt / this.t.sled.accelTau);
      if (this.surgeHold > 0) {
        // 保つ間は、減った分を足し直す
        this.surgeHold = Math.max(this.surgeHold - dt, 0);
        this.sled.speed += feel.surgeSpeed - this.surgeSpeed;
        this.surgeSpeed = feel.surgeSpeed;
        return;
      }
      const drop =
        feel.surgeTau > 0
          ? this.surgeSpeed * (1 - Math.exp(-simDt / feel.surgeTau))
          : this.surgeSpeed;
      this.surgeSpeed -= drop;
      this.sled.speed -= drop;
      if (this.surgeSpeed < 1e-4) {
        this.sled.speed -= this.surgeSpeed;
        this.surgeSpeed = 0;
      }
    }
  }

  /**
   * 道の分岐で、道が左右に広がる・寄る分だけ、ソリを道と一緒に動かす（011 REQ-COURSE-12）。
   * 動かしたあとの範囲（分離帯の先端を含む）に収める
   */
  private followFork(side: -1 | 1, spread0: number): void {
    const st = this.t.sled;
    const spread = forkSpreadAt(this.stage.course, this.sled.distance, st.roadHalfWidth);
    if (spread === 0 && spread0 === 0) return;
    const move = side * (spread - spread0);
    const s = this.sled;
    s.x += move;
    s.targetX += move;
    const b = spread === 0 ? roadBounds(st) : forkBounds(st, spread, side);
    this.bounds = b;
    s.targetX = Math.min(Math.max(s.targetX, b.lo), b.hi);
    if (s.x <= b.lo || s.x >= b.hi) {
      s.x = Math.min(Math.max(s.x, b.lo), b.hi);
      s.vx = 0;
    }
  }

  /** この入力をそのまま足した目標横位置（端で切る前）が、端を超えた量を溜める */
  private accumulatePush(input: InputFrame): void {
    const { sled: st } = this.t;
    const move = input.steer * st.steerGain + input.flick * st.dashDistance;
    if (move === 0) return;
    const dir: -1 | 1 = move > 0 ? 1 : -1;
    if (this.pushSide !== 0 && dir !== this.pushSide) {
      this.pushSide = 0;
      this.pushAmount = 0;
    }
    const next = this.sled.targetX + move;
    const over = dir > 0 ? next - this.bounds.hi : this.bounds.lo - next;
    if (over <= 0) return;
    this.pushSide = dir;
    this.pushAmount += Math.min(over, Math.abs(move));
  }

  /** 押し込みが足りていて、ソリがその側の端にいれば scrape を出す */
  private checkScrape(): void {
    const { feel } = this.t;
    if (this.pushSide === 0 || this.pushAmount < feel.scrapeMinPush || this.scrapeCooldown > 0) {
      return;
    }
    const edge = this.pushSide > 0 ? this.bounds.hi : -this.bounds.lo;
    if (this.sled.x * this.pushSide < edge - feel.scrapeEdgeZone) return;
    this.events.push({ type: 'scrape', side: this.pushSide, push: this.pushAmount });
    this.pushAmount = 0;
    this.scrapeCooldown = feel.scrapeInterval;
  }

  /** 地面の曲がりについていけないほど速ければ、地面から離れる（REQ-COURSE-09） */
  private checkHop(): void {
    const { feel, course } = this.t;
    const v = this.sled.speed;
    const lift = -v * v * curvatureAt(this.stage.course, this.sled.distance) - feel.gravity;
    if (lift < course.hopMinAccel) return;
    this.airborne = true;
    this.hop = true;
    this.spinning = false;
    this.vy = 0;
    this.events.push({ type: 'hop' });
  }

  private stepAir(dt: number): void {
    const { feel, score } = this.t;
    // y は地面からの高さ。地面が上に凸なら（頂上の先で下がっていく）、その分だけ離れていく
    const v = this.sled.speed;
    this.vy += (-feel.gravity - v * v * curvatureAt(this.stage.course, this.sled.distance)) * dt;
    this.y += this.vy * dt;
    if (!this.hop || this.spinning) this.spin += this.spinDir * feel.spinSpeed * dt;
    if (this.y <= 0 && this.hop && !this.spinning) {
      // フリックせずに着地：トリックにしない
      this.y = 0;
      this.vy = 0;
      this.spin = 0;
      this.prevSpin = 0;
      this.airborne = false;
      this.hop = false;
      this.events.push({ type: 'land' });
      return;
    }
    if (this.y <= 0) {
      this.hop = false;
      this.spinning = false;
      const turns = trickTurns(this.spin);
      const points = addComboScore(this.score, trickBase(this.spin, score), score);
      this.score.tricks += 1;
      this.y = 0;
      this.vy = 0;
      this.spin = 0;
      this.prevSpin = 0;
      this.airborne = false;
      this.events.push({ type: 'land' }, { type: 'trick', turns, points });
    }
  }

  private stepBoost(dt: number): void {
    const { feel } = this.t;
    if (this.boostTime > 0) {
      this.boostTime -= dt;
      if (this.boostTime <= 0) {
        this.boostTime = 0;
        this.boostGauge = 0;
        this.events.push({ type: 'boostEnd' });
      } else {
        this.boostGauge = this.boostTime / feel.boostDuration;
      }
    } else if (this.boostGauge >= 1 && !this.finished) {
      this.boostGauge = 1;
      this.boostTime = feel.boostDuration;
      this.sled.speed += feel.boostKick;
      this.events.push({ type: 'boost' });
    }
  }

  private addGauge(amount: number): void {
    if (this.boosting) return;
    this.boostGauge = Math.min(this.boostGauge + amount, 1);
  }

  private collide(): void {
    const { sled, prevSled, entities, footprints } = this;
    const { collision, feel, score } = this.t;
    const halfW = this.t.sled.halfWidth;
    const halfD = collision.sledHalfLength;
    const rear = sled.distance - halfD;
    const dodgeDist = sled.speed * feel.nearMissDodgeTime;
    const limit = sled.distance + halfD + Math.max(collision.lookAhead, dodgeDist);

    // 後ろへ抜けたものは走査の対象から外す
    while (this.cursor < entities.length) {
      const e = entities[this.cursor] as Entity;
      const fp = footprints[this.cursor] as Footprint;
      const behind = e.d + fp.halfD < prevSled.distance - halfD;
      const settled = e.kind !== 'obstacle' || e.passed || e.hit;
      if (!(behind && settled)) break;
      this.cursor += 1;
    }

    for (let i = this.cursor; i < entities.length; i++) {
      const e = entities[i] as Entity;
      const fp = footprints[i] as Footprint;
      if (e.d - this.maxHalfD > limit) break;
      if (e.hit && e.kind !== 'obstacle') continue;
      const rect = { x: e.x, d: e.d, halfW: fp.halfW, halfD: fp.halfD };
      const touching = (): boolean =>
        sweptOverlaps(sled.x, halfW, prevSled.distance, sled.distance, halfD, rect);

      switch (e.kind) {
        case 'obstacle': {
          if (e.hit || e.passed) break;
          const zOverlap =
            Math.min(prevSled.distance, sled.distance) - halfD < e.d + fp.halfD &&
            e.d - fp.halfD < sled.distance + halfD;
          if (touching() && this.y < fp.height) {
            this.hitObstacle(e);
            break;
          }
          const hitW = halfW + fp.halfW;
          const frontGap = e.d - fp.halfD - (sled.distance + halfD);
          if (
            !this.airborne &&
            frontGap >= 0 &&
            frontGap <= dodgeDist &&
            Math.abs(sled.x - e.x) < hitW
          ) {
            e.threatened = true;
          }
          if (zOverlap) {
            if (this.airborne) e.minGap = AIRBORNE_PASS;
            else if (e.minGap !== AIRBORNE_PASS) {
              e.minGap = Math.min(e.minGap, Math.abs(sled.x - e.x) - hitW);
            }
          }
          if (!e.nearMissed && e.threatened && !this.airborne && e.minGap !== AIRBORNE_PASS) {
            const clearedEarly =
              frontGap >= 0 &&
              canClearBeforeHit(sled, e.x, hitW, frontGap, sled.speed, this.t.sled);
            const clearedPassing = frontGap < 0 && Math.abs(sled.x - e.x) >= hitW;
            if (clearedEarly || clearedPassing) {
              e.nearMissed = true;
              const side: -1 | 1 = sled.targetX >= e.x ? -1 : 1;
              const given = this.triggerNearMiss(e.id, side);
              e.nearMissPoints = given.points;
              e.nearMissGauge = given.gauge;
            }
          }
          if (rear > e.d + fp.halfD) {
            e.passed = true;
          }
          break;
        }
        case 'coin':
        case 'fuel': {
          const radius = fp.halfW;
          if (
            sweptTouchesCircle(
              sled.x,
              halfW,
              prevSled.distance,
              sled.distance,
              halfD,
              e.x,
              e.d,
              radius,
            )
          ) {
            e.hit = true;
            e.hitTime = this.time;
            let points = 0;
            if (e.kind === 'coin') {
              points = addComboScore(this.score, score.coin, score);
              this.score.coins += 1;
            } else {
              this.score.fuels += 1;
              this.addGauge(feel.fuelGauge);
            }
            this.events.push({ type: 'pickup', entityId: e.id, kind: e.kind, points });
          }
          break;
        }
        case 'ramp': {
          if (!this.airborne && touching()) {
            e.hit = true;
            e.hitTime = this.time;
            this.airborne = true;
            this.vy = feel.jumpVelocity;
            this.spin = 0;
            this.spinDir = sled.vx < 0 ? -1 : 1;
            this.events.push({ type: 'jump', entityId: e.id });
          }
          break;
        }
        case 'boostPad': {
          if (!this.airborne && touching()) {
            e.hit = true;
            e.hitTime = this.time;
            sled.speed += feel.padBoost;
            this.events.push({ type: 'boostPad', entityId: e.id });
          }
          break;
        }
        case 'goal': {
          if (!this.finished && sled.distance + halfD >= e.d) {
            e.hit = true;
            e.hitTime = this.time;
            this.finished = true;
            this.finishTime = this.time;
            this.finishPlace = computePlace(sled.distance, true, this.time, this.rivals);
            this.events.push({ type: 'goal', time: this.time });
          }
          break;
        }
      }
    }
  }

  private hitObstacle(e: Entity): void {
    const { score } = this.t;
    const speedBefore = this.sled.speed;
    e.hit = true;
    e.hitTime = this.time;
    if (this.boosting) {
      const points = addComboScore(this.score, score.smash, score);
      this.score.smashes += 1;
      this.events.push({ type: 'smash', entityId: e.id, speedBefore, points });
    } else {
      applyCrash(this.sled, this.t.sled);
      // 減速の後に引きすぎないよう、ひと伸びは消す（REQ-FEEL-14）
      this.surgeSpeed = 0;
      this.surgeTimer = 0;
      this.surgeHold = 0;
      breakCombo(this.score);
      this.score.crashes += 1;
      // 手前で出したニアミスのあとで同じ障害物にぶつかったら、そのニアミスを取り消す（REQ-FEEL-01）
      if (e.nearMissed) {
        this.score.points = Math.max(this.score.points - e.nearMissPoints, 0);
        this.score.nearMisses = Math.max(this.score.nearMisses - 1, 0);
        this.boostGauge = Math.max(this.boostGauge - e.nearMissGauge, 0);
        e.nearMissPoints = 0;
        e.nearMissGauge = 0;
      }
      this.events.push({ type: 'crash', entityId: e.id, speedBefore });
    }
  }

  /** ニアミスを発動し、加えた得点と実際に増えたゲージを返す（取り消し用。REQ-FEEL-01） */
  private triggerNearMiss(entityId: number, side?: -1 | 1): { points: number; gauge: number } {
    const { feel, score } = this.t;
    const points = addComboScore(this.score, score.nearMiss, score);
    this.score.nearMisses += 1;
    const gaugeBefore = this.boostGauge;
    this.addGauge(feel.nearMissGauge);
    const gauge = this.boostGauge - gaugeBefore;
    if (this.slowTimer <= 0 && this.slowCooldown <= 0) {
      this.slowTimer = feel.slowDuration;
      this.timeScale = slowTimeScale(this.slowTimer, feel);
    }
    // 画面効果（データモッシュと光の閃き）が終わったら、ひと伸びする（REQ-FEEL-14）
    const { vfx } = this.t;
    this.surgeTimer = Math.max(vfx.nearMissDuration, vfx.flashDuration);
    this.events.push(
      side === undefined
        ? { type: 'nearMiss', entityId, points }
        : { type: 'nearMiss', entityId, points, side },
    );
    return { points, gauge };
  }

  /** 敵 NPC を進め、プレイヤーとの接触および直前回避ニアミスを判定する（REQ-RIVAL-02〜05） */
  private stepRivals(simDt: number, realDt: number): void {
    if (this.rivals.length === 0) return;
    const { sled, prevSled } = this;
    const { sled: st, collision, feel, rival: rt, score } = this.t;
    const halfW = st.halfWidth;
    const halfD = collision.sledHalfLength;
    const dodgeDist = sled.speed * feel.nearMissDodgeTime;

    for (const r of this.rivals) {
      stepRival(
        r,
        sled.distance,
        sled.x,
        this.stage,
        this.entities,
        this.footprints,
        st,
        rt,
        feel,
        simDt,
        realDt,
        this.time,
      );

      const frontGap = r.distance - halfD - (sled.distance + halfD);
      // 敵と十分離れたら（再び後方へ下がったとき）、次の追い抜きで再判定できるように戻す
      if (frontGap > dodgeDist * 1.5) {
        r.nearMissed = false;
        r.threatened = false;
      }

      // 接触判定（REQ-RIVAL-04）
      const rect = { x: r.x, d: r.distance, halfW, halfD };
      const touching =
        Math.abs(this.y - r.y) < 1.0 &&
        sweptOverlaps(sled.x, halfW, prevSled.distance, sled.distance, halfD, rect);

      if (touching && r.bumpCooldown <= 0) {
        r.bumpCooldown = rt.bumpCooldown;
        r.threatened = false;
        const pushDir: -1 | 1 = sled.x >= r.x ? 1 : -1;
        if (this.boosting) {
          r.stunTimer = rt.smashStunTime;
          r.vy = 7;
          r.vx = -pushDir * 12;
          const points = addComboScore(this.score, score.smash, score);
          this.score.smashes += 1;
          this.events.push({ type: 'rivalSmash', rivalId: r.id, points });
        } else {
          sled.speed = Math.max(sled.speed * rt.bumpSpeedRetention, st.minSpeed);
          sled.vx += pushDir * rt.bumpPushVx;
          sled.targetX = Math.min(
            Math.max(sled.targetX + pushDir * 0.6, this.bounds.lo),
            this.bounds.hi,
          );
          r.vx -= pushDir * rt.bumpPushVx;
          this.events.push({ type: 'rivalBump', rivalId: r.id, side: -pushDir as -1 | 1 });
        }
        continue;
      }

      // 直前回避ニアミス判定（REQ-RIVAL-05：ぶつかる手前で避け切れる十分な入力が入った瞬間に発火）
      const hitW = halfW * 2;
      if (
        !this.airborne &&
        r.y < 0.5 &&
        frontGap >= 0 &&
        frontGap <= dodgeDist &&
        Math.abs(sled.x - r.x) < hitW
      ) {
        r.threatened = true;
      }
      if (!r.nearMissed && r.threatened && !this.airborne && r.y < 0.5) {
        const closingSpeed = Math.max(sled.speed - r.speed, 1);
        const clearedEarly =
          frontGap >= 0 && canClearBeforeHit(sled, r.x, hitW, frontGap, closingSpeed, st);
        const clearedPassing = frontGap < 0 && Math.abs(sled.x - r.x) >= hitW;
        if (clearedEarly || clearedPassing) {
          r.nearMissed = true;
          r.threatened = false;
          const side: -1 | 1 = sled.targetX >= r.x ? -1 : 1;
          this.triggerNearMiss(-1, side);
        }
      }
    }
  }
}
