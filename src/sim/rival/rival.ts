import type { RivalTuning, SledTuning } from '../../config/tuning.ts';
import { forkBounds, roadBounds } from '../sled/sledPhysics.ts';
import { forkSpreadAt } from '../stage/course.ts';
import type { Entity } from '../stage/entity.ts';
import type { Footprint } from '../stage/footprint.ts';
import type { StageDef } from '../stage/stageDef.ts';
import { segmentAt } from '../stage/stageDef.ts';

/** 敵 NPC の識別テーマカラー（シアン、ライム、マゼンタ） */
export const RIVAL_COLORS: readonly number[] = [0x2ec4f1, 0x6be044, 0xe8489c];

/** スタート時の初期横位置（中央 x=0 のプレイヤー進路を塞がない左右グリッド） */
const START_LANES: readonly number[] = [-1.9, 1.9, -1.5, 1.5, -2.2];

/** 敵 NPC 1 台のシミュレーション状態（013 design）。three / DOM に依存しない */
export interface RivalState {
  readonly id: number;
  readonly color: number;
  /** 個別の基本ペース係数オフセット */
  readonly paceOffset: number;
  /** リズム変動の位相（rad） */
  readonly wavePhase: number;
  x: number;
  prevX: number;
  vx: number;
  targetX: number;
  distance: number;
  prevDistance: number;
  speed: number;
  /** 吹き飛び演出用の高さ・縦速度・回転 */
  y: number;
  prevY: number;
  vy: number;
  spin: number;
  prevSpin: number;
  /** プレイヤーとの連続接触を防ぐ残り時間（s） */
  bumpCooldown: number;
  /** ブーストで弾き飛ばされた後の減速残り時間（s） */
  stunTimer: number;
  /** 直前（nearMissDodgeTime 以内）にプレイヤーと横幅が重なっていた */
  threatened: boolean;
  /** 追い抜き時のニアミス判定済みフラグ（再び後方へ下がると解除） */
  nearMissed: boolean;
  finished: boolean;
  finishTime: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/** ステージ開始時の敵 NPC を決定的に生成する（REQ-RIVAL-01） */
export function createRivals(
  stage: StageDef,
  sledTuning: SledTuning,
  rivalTuning: RivalTuning,
): RivalState[] {
  const count = Math.max(0, Math.floor(rivalTuning.count));
  const bounds = roadBounds(sledTuning);
  const startSpeed = sledTuning.startSpeed;
  const rivals: RivalState[] = [];

  for (let i = 0; i < count; i++) {
    const lane = START_LANES[i % START_LANES.length] ?? 0;
    const x = clamp(lane, bounds.lo, bounds.hi);
    const distance = (i + 1) * rivalTuning.startDistanceStep;
    const centered = count > 1 ? i / (count - 1) - 0.5 : 0;
    // 先頭側ほどやや抑えめ、後方側ほど追い上げやすいペース差で競り合いを生む
    const paceOffset = -centered * 2 * rivalTuning.paceSpread;
    const color = RIVAL_COLORS[i % RIVAL_COLORS.length] ?? 0x2ec4f1;
    // ステージ長を超えるスタート位置にはしない
    const clampedDist = Math.min(distance, Math.max(stage.length - 10, 0));

    rivals.push({
      id: i,
      color,
      paceOffset,
      wavePhase: i * 2.1,
      x,
      prevX: x,
      vx: 0,
      targetX: x,
      distance: clampedDist,
      prevDistance: clampedDist,
      speed: startSpeed,
      y: 0,
      prevY: 0,
      vy: 0,
      spin: 0,
      prevSpin: 0,
      bumpCooldown: 0,
      stunTimer: 0,
      threatened: false,
      nearMissed: false,
      finished: false,
      finishTime: 0,
    });
  }
  return rivals;
}

/**
 * プレイヤーの進行距離に合わせて敵 NPC の目標速度を求める（REQ-RIVAL-02）。
 * gap = rival.distance - playerDistance（敵が前にいると正、後ろにいると負）。
 */
export function rivalTargetSpeed(
  rival: Pick<RivalState, 'distance' | 'paceOffset' | 'wavePhase' | 'stunTimer'>,
  playerDistance: number,
  cruise: number,
  time: number,
  t: RivalTuning,
): number {
  if (rival.stunTimer > 0) return cruise * 0.55;
  const gap = rival.distance - playerDistance;
  const adjust =
    gap < 0
      ? Math.min(-gap * t.catchUpGain, t.catchUpMax)
      : -Math.min(gap * t.holdBackGain, t.holdBackMax);
  const personal =
    cruise * (rival.paceOffset + t.waveAmp * Math.sin(time * t.waveFreq + rival.wavePhase));
  return clamp(cruise + adjust + personal, cruise * t.minSpeedFactor, cruise * t.maxSpeedFactor);
}

/**
 * 前方の障害物を先読みし、道幅の中で安全な横位置を選ぶ（REQ-RIVAL-03）。
 */
export function chooseSafeTargetX(
  rival: Pick<RivalState, 'x' | 'distance'>,
  bounds: { readonly lo: number; readonly hi: number },
  entities: readonly Entity[],
  footprints: readonly Footprint[],
  halfW: number,
  t: RivalTuning,
): number {
  const minD = rival.distance - 1;
  const maxD = rival.distance + t.avoidLookAhead;

  // 前方の未破壊障害物を集める
  const threats: { readonly x: number; readonly d: number; readonly clear: number }[] = [];
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i] as Entity;
    if (e.d < minD) continue;
    if (e.d > maxD) break;
    if (e.kind !== 'obstacle' || e.hit) continue;
    const fp = footprints[i] as Footprint;
    threats.push({ x: e.x, d: e.d, clear: halfW + fp.halfW + t.avoidMargin });
  }

  const curX = clamp(rival.x, bounds.lo, bounds.hi);
  if (threats.length === 0) return curX;

  // 候補位置：現在位置＋道幅内の等間隔サンプル点
  const SAMPLES = 9;
  let bestX = curX;
  let bestCost = Infinity;

  for (let s = -1; s < SAMPLES; s++) {
    const cx =
      s === -1 ? curX : bounds.lo + ((bounds.hi - bounds.lo) * s) / Math.max(SAMPLES - 1, 1);
    let cost = Math.abs(cx - curX) * 0.35;
    for (const th of threats) {
      const dx = Math.abs(cx - th.x);
      if (dx < th.clear) {
        const urgency = 1 + (maxD - th.d) / Math.max(t.avoidLookAhead, 1);
        const overlap = (th.clear - dx) / th.clear;
        cost += (50 + 100 * overlap) * urgency;
      }
    }
    if (cost < bestCost) {
      bestCost = cost;
      bestX = cx;
    }
  }

  return clamp(bestX, bounds.lo, bounds.hi);
}

/** 敵 NPC 1 台を 1 ステップ進める（REQ-RIVAL-02, REQ-RIVAL-03） */
export function stepRival(
  rival: RivalState,
  playerDistance: number,
  stage: StageDef,
  entities: readonly Entity[],
  footprints: readonly Footprint[],
  sledTuning: SledTuning,
  rivalTuning: RivalTuning,
  gravity: number,
  simDt: number,
  realDt: number,
  time: number,
): void {
  rival.prevX = rival.x;
  rival.prevDistance = rival.distance;
  rival.prevY = rival.y;
  rival.prevSpin = rival.spin;

  if (rival.bumpCooldown > 0) rival.bumpCooldown = Math.max(rival.bumpCooldown - realDt, 0);
  if (rival.stunTimer > 0) rival.stunTimer = Math.max(rival.stunTimer - simDt, 0);

  // 吹き飛び中の縦運動と回転
  if (rival.y > 0 || rival.vy > 0) {
    rival.vy -= gravity * simDt;
    rival.y += rival.vy * simDt;
    rival.spin += 10 * simDt;
    if (rival.y <= 0) {
      rival.y = 0;
      rival.vy = 0;
      rival.spin = 0;
    }
  }

  // 横の通行可能範囲（分岐区間にも対応）
  const side: -1 | 1 = rival.x >= 0 ? 1 : -1;
  const spread0 = forkSpreadAt(stage.course, rival.distance, sledTuning.roadHalfWidth);
  const bounds0 = spread0 === 0 ? roadBounds(sledTuning) : forkBounds(sledTuning, spread0, side);

  // 目標速度へ指数追従（ラバーバンド）
  const cruise = segmentAt(stage, rival.distance).cruiseSpeed;
  const targetSpeed = rivalTargetSpeed(rival, playerDistance, cruise, time, rivalTuning);
  const k = rivalTuning.speedTau > 0 ? 1 - Math.exp(-simDt / rivalTuning.speedTau) : 1;
  rival.speed += (targetSpeed - rival.speed) * k;
  rival.distance += rival.speed * simDt;

  // 障害物回避の目標横位置を更新（吹き飛び中はそのまま流れる）
  if (rival.stunTimer <= 0) {
    rival.targetX = chooseSafeTargetX(
      rival,
      bounds0,
      entities,
      footprints,
      sledTuning.halfWidth,
      rivalTuning,
    );
    const diff = rival.targetX - rival.x;
    const desiredVx = clamp(diff * 5, -rivalTuning.lateralSpeed, rivalTuning.lateralSpeed);
    const dv = desiredVx - rival.vx;
    const maxDv = rivalTuning.lateralAccel * simDt;
    rival.vx += clamp(dv, -maxDv, maxDv);
  } else {
    // 弾き飛び後は横速度を減衰
    rival.vx *= Math.exp(-3 * simDt);
  }

  rival.x += rival.vx * simDt;

  // 分岐の広がり・収束に追従し、道幅の端で止める
  const spread1 = forkSpreadAt(stage.course, rival.distance, sledTuning.roadHalfWidth);
  if (spread1 !== 0 || spread0 !== 0) {
    rival.x += side * (spread1 - spread0);
  }
  const bounds1 = spread1 === 0 ? roadBounds(sledTuning) : forkBounds(sledTuning, spread1, side);
  if (rival.x <= bounds1.lo || rival.x >= bounds1.hi) {
    rival.x = clamp(rival.x, bounds1.lo, bounds1.hi);
    rival.vx = 0;
  }

  // ゴール判定
  if (!rival.finished && rival.distance >= stage.length) {
    rival.finished = true;
    rival.finishTime = time;
  }
}

/** プレイヤーの現在順位（1..rivals.length + 1）を計算する（REQ-RIVAL-06） */
export function computePlace(
  playerDistance: number,
  playerFinished: boolean,
  playerFinishTime: number,
  rivals: readonly Pick<RivalState, 'distance' | 'finished' | 'finishTime'>[],
): number {
  let ahead = 0;
  for (const r of rivals) {
    if (playerFinished) {
      if (r.finished && r.finishTime < playerFinishTime) ahead += 1;
    } else if (r.finished || r.distance > playerDistance) {
      ahead += 1;
    }
  }
  return ahead + 1;
}
