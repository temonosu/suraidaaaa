import type { FeelTuning, RivalTuning, SledTuning } from '../../config/tuning.ts';
import { forkBounds, roadBounds } from '../sled/sledPhysics.ts';
import { forkSpreadAt } from '../stage/course.ts';
import type { Entity } from '../stage/entity.ts';
import type { Footprint } from '../stage/footprint.ts';
import type { StageDef } from '../stage/stageDef.ts';
import { segmentAt } from '../stage/stageDef.ts';

/** 敵 NPC の識別テーマカラー（シアン、ライム、マゼンタ） */
export const RIVAL_COLORS: readonly number[] = [0x2ec4f1, 0x6be044, 0xe8489c];

/** 敵 NPC の AI 個性（REQ-RIVAL-09） */
export type RivalPersonality = 'daredevil' | 'cruiser' | 'blocker';

export const RIVAL_PERSONALITIES: readonly RivalPersonality[] = [
  'daredevil', // 0: シアン（キワ攻め・アクロバット型）
  'cruiser', // 1: ライム（安全ライン・後半伸び型）
  'blocker', // 2: マゼンタ（アグレッシブ・ブロック型）
];

export interface RivalProfile {
  readonly personality: RivalPersonality;
  /** 回避先読み距離の倍率 */
  readonly lookAheadScale: number;
  /** 回避マージンの倍率 */
  readonly marginScale: number;
  /** 横移動の最高速倍率 */
  readonly lateralSpeedScale: number;
  /** 横移動の加速度倍率 */
  readonly lateralAccelScale: number;
  /** ジャンプ台・加速パネルを狙う強さ（コスト減算） */
  readonly gimmickDesire: number;
  /** 背後から迫るプレイヤーをブロックする強さ（0 ならしない） */
  readonly blockStrength: number;
  /** ステージ後半（進行率 0..1）に上乗せするペース倍率 */
  readonly latePaceBonus: number;
}

export const RIVAL_PROFILES: Readonly<Record<RivalPersonality, RivalProfile>> = {
  daredevil: {
    personality: 'daredevil',
    lookAheadScale: 0.62,
    marginScale: 0.45,
    lateralSpeedScale: 1.38,
    lateralAccelScale: 1.75,
    gimmickDesire: 14,
    blockStrength: 0,
    latePaceBonus: 0,
  },
  cruiser: {
    personality: 'cruiser',
    lookAheadScale: 1.45,
    marginScale: 1.35,
    lateralSpeedScale: 0.88,
    lateralAccelScale: 0.8,
    gimmickDesire: 3,
    blockStrength: 0,
    latePaceBonus: 0.055,
  },
  blocker: {
    personality: 'blocker',
    lookAheadScale: 0.95,
    marginScale: 0.85,
    lateralSpeedScale: 1.12,
    lateralAccelScale: 1.25,
    gimmickDesire: 5,
    blockStrength: 1.0,
    latePaceBonus: 0.015,
  },
};

/** スタート時の初期横位置（中央 x=0 のプレイヤー進路を塞がない左右グリッド） */
const START_LANES: readonly number[] = [-1.9, 1.9, -1.5, 1.5, -2.2];

/** 敵 NPC 1 台のシミュレーション状態（013 design）。three / DOM に依存しない */
export interface RivalState {
  readonly id: number;
  readonly color: number;
  readonly personality: RivalPersonality;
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
  /** 吹き飛び・ジャンプ台用の高さ・縦速度・回転 */
  y: number;
  prevY: number;
  vy: number;
  spin: number;
  prevSpin: number;
  /** プレイヤーとの連続接触を防ぐ残り時間（s） */
  bumpCooldown: number;
  /** ブーストで弾き飛ばされた後の減速残り時間（s） */
  stunTimer: number;
  /** 加速パネル・追い抜き抵抗ブーストの残り時間（s。> 0 で青い炎） */
  boostTimer: number;
  /** 追い抜き抵抗ブーストの再発動クールダウン（s） */
  boostCooldown: number;
  /** 急旋回中の向き（見た目・姿勢用） */
  sharpDir: -1 | 0 | 1;
  /** 直近で踏んだギミックのエンティティ ID（二重発動防止） */
  lastGimmickId: number;
  /** 直前（nearMissDodgeTime 以内）にプレイヤーと横幅が重なっていた */
  threatened: boolean;
  /** 追い抜き時のニアミス判定済みフラグ（再び後方へ下がると解除） */
  nearMissed: boolean;
  finished: boolean;
  finishTime: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/** ステージ開始時の敵 NPC を決定的に生成する（REQ-RIVAL-01, REQ-RIVAL-09） */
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
    const personality = RIVAL_PERSONALITIES[i % RIVAL_PERSONALITIES.length] ?? 'daredevil';
    // ステージ長を超えるスタート位置にはしない
    const clampedDist = Math.min(distance, Math.max(stage.length - 10, 0));

    rivals.push({
      id: i,
      color,
      personality,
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
      boostTimer: 0,
      boostCooldown: 0,
      sharpDir: 0,
      lastGimmickId: -1,
      threatened: false,
      nearMissed: false,
      finished: false,
      finishTime: 0,
    });
  }
  return rivals;
}

/**
 * プレイヤーの進行距離と AI 個性に合わせて敵 NPC の目標速度を求める（REQ-RIVAL-02, REQ-RIVAL-09）。
 * gap = rival.distance - playerDistance（敵が前にいると正、後ろにいると負）。
 */
export function rivalTargetSpeed(
  rival: Pick<RivalState, 'distance' | 'paceOffset' | 'wavePhase' | 'stunTimer'> & {
    readonly personality?: RivalPersonality;
    readonly boostTimer?: number;
  },
  playerDistance: number,
  cruise: number,
  time: number,
  t: RivalTuning,
  progress = 0,
): number {
  if (rival.stunTimer > 0) return cruise * 0.55;
  const profile = RIVAL_PROFILES[rival.personality ?? 'daredevil'];
  const gap = rival.distance - playerDistance;
  const adjust =
    gap < 0
      ? Math.min(-gap * t.catchUpGain, t.catchUpMax)
      : -Math.min(gap * t.holdBackGain, t.holdBackMax);
  // 後半伸び型（cruiser）などはステージ進行率に応じてじわじわ加速
  const lateFactor = clamp((progress - 0.35) / 0.65, 0, 1);
  const lateBonus = cruise * profile.latePaceBonus * lateFactor;
  const boostBonus = (rival.boostTimer ?? 0) > 0 ? cruise * 0.18 : 0;
  const personal =
    cruise * (rival.paceOffset + t.waveAmp * Math.sin(time * t.waveFreq + rival.wavePhase));
  const maxFactor = (rival.boostTimer ?? 0) > 0 ? t.maxSpeedFactor + 0.14 : t.maxSpeedFactor;
  return clamp(
    cruise + adjust + personal + lateBonus + boostBonus,
    cruise * t.minSpeedFactor,
    cruise * maxFactor,
  );
}

/**
 * 前方の障害物・ギミック・プレイヤー位置を踏まえ、AI 個性に応じた目標横位置を選ぶ（REQ-RIVAL-03, REQ-RIVAL-09）。
 */
export function chooseSafeTargetX(
  rival: Pick<RivalState, 'x' | 'distance'> & { readonly personality?: RivalPersonality },
  bounds: { readonly lo: number; readonly hi: number },
  entities: readonly Entity[],
  footprints: readonly Footprint[],
  halfW: number,
  t: RivalTuning,
  playerDistance = -1e9,
  playerX = 0,
): number {
  const profile = RIVAL_PROFILES[rival.personality ?? 'daredevil'];
  const lookAhead = t.avoidLookAhead * profile.lookAheadScale;
  const margin = t.avoidMargin * profile.marginScale;
  const minD = rival.distance - 1;
  const maxD = rival.distance + lookAhead;
  const gimmickMaxD = rival.distance + Math.max(lookAhead, 24);

  const threats: { readonly x: number; readonly d: number; readonly clear: number }[] = [];
  const gimmicks: { readonly x: number; readonly d: number; readonly halfW: number }[] = [];

  for (let i = 0; i < entities.length; i++) {
    const e = entities[i] as Entity;
    if (e.d < minD) continue;
    if (e.d > Math.max(maxD, gimmickMaxD)) break;
    if (e.kind === 'obstacle' && !e.hit && e.d <= maxD) {
      const fp = footprints[i] as Footprint;
      threats.push({ x: e.x, d: e.d, clear: halfW + fp.halfW + margin });
    } else if (
      profile.gimmickDesire > 0 &&
      (e.kind === 'ramp' || e.kind === 'boostPad') &&
      e.d <= gimmickMaxD
    ) {
      const fp = footprints[i] as Footprint;
      gimmicks.push({ x: e.x, d: e.d, halfW: fp.halfW });
    }
  }

  const curX = clamp(rival.x, bounds.lo, bounds.hi);
  // 背後から迫るプレイヤーを軽くブロックするか（blocker 個性）
  const gap = rival.distance - playerDistance;
  const wantBlock =
    profile.blockStrength > 0 && gap > 2 && gap < 24 && Math.abs(playerX - curX) < 2.8;

  if (threats.length === 0 && gimmicks.length === 0 && !wantBlock) return curX;

  // 候補位置：現在位置＋道幅内の等間隔サンプル点（ブロック対象があればプレイヤー X も候補に含める）
  const SAMPLES = 9;
  let bestX = curX;
  let bestCost = Infinity;

  const evalCandidate = (cx: number): void => {
    let cost = Math.abs(cx - curX) * 0.35;
    // 1. 障害物回避（最優先）
    for (const th of threats) {
      const dx = Math.abs(cx - th.x);
      if (dx < th.clear) {
        const urgency = 1 + (maxD - th.d) / Math.max(lookAhead, 1);
        const overlap = (th.clear - dx) / th.clear;
        cost += (60 + 110 * overlap) * urgency;
      }
    }
    // 2. ジャンプ台・加速パネル狙い（daredevil が特に積極的）
    for (const g of gimmicks) {
      if (Math.abs(cx - g.x) <= g.halfW * 0.85) {
        const nearK = 1 - Math.max(0, g.d - rival.distance) / Math.max(gimmickMaxD - minD, 1);
        cost -= profile.gimmickDesire * (0.5 + 0.5 * nearK);
      }
    }
    // 3. 背後プレイヤーの進路ブロック（blocker 個性。障害物回避よりずっと弱い重み）
    if (wantBlock) {
      cost += Math.abs(cx - clamp(playerX, bounds.lo, bounds.hi)) * 1.4 * profile.blockStrength;
    }
    if (cost < bestCost) {
      bestCost = cost;
      bestX = cx;
    }
  };

  evalCandidate(curX);
  for (let s = 0; s < SAMPLES; s++) {
    evalCandidate(bounds.lo + ((bounds.hi - bounds.lo) * s) / Math.max(SAMPLES - 1, 1));
  }
  if (wantBlock) evalCandidate(clamp(playerX, bounds.lo, bounds.hi));

  return clamp(bestX, bounds.lo, bounds.hi);
}

/** 敵 NPC 1 台を 1 ステップ進める（REQ-RIVAL-02, REQ-RIVAL-03, REQ-RIVAL-09） */
export function stepRival(
  rival: RivalState,
  playerDistance: number,
  playerX: number,
  stage: StageDef,
  entities: readonly Entity[],
  footprints: readonly Footprint[],
  sledTuning: SledTuning,
  rivalTuning: RivalTuning,
  feel: Pick<FeelTuning, 'gravity' | 'jumpVelocity' | 'padBoost'>,
  simDt: number,
  realDt: number,
  time: number,
): void {
  const profile = RIVAL_PROFILES[rival.personality];
  rival.prevX = rival.x;
  rival.prevDistance = rival.distance;
  rival.prevY = rival.y;
  rival.prevSpin = rival.spin;

  if (rival.bumpCooldown > 0) rival.bumpCooldown = Math.max(rival.bumpCooldown - realDt, 0);
  if (rival.stunTimer > 0) rival.stunTimer = Math.max(rival.stunTimer - simDt, 0);
  if (rival.boostTimer > 0) rival.boostTimer = Math.max(rival.boostTimer - simDt, 0);
  if (rival.boostCooldown > 0) rival.boostCooldown = Math.max(rival.boostCooldown - simDt, 0);

  // 吹き飛び・ジャンプ中の縦運動と回転
  if (rival.y > 0 || rival.vy > 0) {
    rival.vy -= feel.gravity * simDt;
    rival.y += rival.vy * simDt;
    rival.spin += (rival.stunTimer > 0 ? 10 : 7) * simDt;
    if (rival.y <= 0) {
      rival.y = 0;
      rival.vy = 0;
      rival.spin = 0;
    }
  }

  // アグレッシブ型（blocker）：すぐ後ろから抜かれそうになると短時間ブーストで抵抗
  const gap = rival.distance - playerDistance;
  if (
    profile.blockStrength > 0 &&
    gap > 0 &&
    gap < 10 &&
    rival.boostTimer <= 0 &&
    rival.boostCooldown <= 0 &&
    rival.stunTimer <= 0
  ) {
    rival.boostTimer = 1.4;
    rival.boostCooldown = 6.5;
    rival.speed += 6;
  }

  // 横の通行可能範囲（分岐区間にも対応）
  const side: -1 | 1 = rival.x >= 0 ? 1 : -1;
  const spread0 = forkSpreadAt(stage.course, rival.distance, sledTuning.roadHalfWidth);
  const bounds0 = spread0 === 0 ? roadBounds(sledTuning) : forkBounds(sledTuning, spread0, side);

  // 目標速度へ指数追従（ラバーバンド＋個性）
  const cruise = segmentAt(stage, rival.distance).cruiseSpeed;
  const progress = stage.length > 0 ? clamp(rival.distance / stage.length, 0, 1) : 0;
  const targetSpeed = rivalTargetSpeed(rival, playerDistance, cruise, time, rivalTuning, progress);
  const k = rivalTuning.speedTau > 0 ? 1 - Math.exp(-simDt / rivalTuning.speedTau) : 1;
  rival.speed += (targetSpeed - rival.speed) * k;
  rival.distance += rival.speed * simDt;

  // ギミック連動（ジャンプ台・加速パネル）
  if (rival.y <= 0.05 && rival.stunTimer <= 0) {
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i] as Entity;
      if (e.d < rival.distance - 3) continue;
      if (e.d > rival.distance + 3) break;
      if (e.id === rival.lastGimmickId) continue;
      if (e.kind !== 'ramp' && e.kind !== 'boostPad') continue;
      const fp = footprints[i] as Footprint;
      if (
        Math.abs(e.d - rival.distance) <= fp.halfD + 0.5 &&
        Math.abs(e.x - rival.x) <= fp.halfW + sledTuning.halfWidth
      ) {
        rival.lastGimmickId = e.id;
        if (e.kind === 'ramp') {
          rival.vy = feel.jumpVelocity;
          rival.y = 0.06;
        } else {
          rival.speed += feel.padBoost * 0.75;
          rival.boostTimer = Math.max(rival.boostTimer, 1.0);
        }
        break;
      }
    }
  }

  // 障害物回避・ギミック狙い・ブロックの目標横位置を更新
  if (rival.stunTimer <= 0) {
    rival.targetX = chooseSafeTargetX(
      rival,
      bounds0,
      entities,
      footprints,
      sledTuning.halfWidth,
      rivalTuning,
      playerDistance,
      playerX,
    );
    const maxLat = rivalTuning.lateralSpeed * profile.lateralSpeedScale;
    const maxAcc = rivalTuning.lateralAccel * profile.lateralAccelScale;
    const diff = rival.targetX - rival.x;
    const desiredVx = clamp(diff * 5.5, -maxLat, maxLat);
    const dv = desiredVx - rival.vx;
    const maxDv = maxAcc * simDt;
    rival.vx += clamp(dv, -maxDv, maxDv);
    // キワ攻めなどの素早い横移動を急旋回姿勢として反映
    rival.sharpDir =
      Math.abs(rival.vx) > rivalTuning.lateralSpeed * 0.78 ? (rival.vx > 0 ? 1 : -1) : 0;
  } else {
    rival.vx *= Math.exp(-3 * simDt);
    rival.sharpDir = 0;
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
