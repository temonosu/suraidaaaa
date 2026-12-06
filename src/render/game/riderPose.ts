import { Matrix4, Quaternion, Vector3, type Object3D, type SkinnedMesh } from 'three';
import type { RiderTuning } from '../../config/tuning.ts';

/**
 * 乗り手の姿勢（002 design「乗り手」。REQ-SLED-23〜27）。
 * 姿勢は「乗り手の空間」（乗り手の原点から。右 +X、上 +Y、後ろ +Z。正面は −Z）の値の組で表し、
 * 混ぜた結果から骨の回転を計算する。three の数学だけを使う（描画はしない）
 */

export type Vec3 = readonly [number, number, number];

/** 向きで指定する腕と脚の骨（glTF の名前から「.」を除いたもの） */
export const LIMBS = [
  'UpperArmL',
  'LowerArmL',
  'UpperArmR',
  'LowerArmR',
  'UpperLegL',
  'LowerLegL',
  'FootL',
  'UpperLegR',
  'LowerLegR',
  'FootR',
] as const;
export type Limb = (typeof LIMBS)[number];

/** 1 つの姿勢 */
export interface Pose {
  /** 上体の前への曲げ（rad。前が正） */
  readonly bend: number;
  /** 上体の横の傾き（rad。右が正） */
  readonly roll: number;
  /** 上体のひねり（rad。右を向くのが正） */
  readonly twist: number;
  /** 腰の前への傾き（rad。前が正） */
  readonly pelvis: number;
  /** 頭の前への傾き（rad。下を向くのが正）と横の傾き（右が正） */
  readonly headPitch: number;
  readonly headRoll: number;
  /** 腰を下げる量（m）と、後ろへずらす量（m） */
  readonly drop: number;
  readonly back: number;
  /** 腕と脚の骨の向き（乗り手の空間。長さは問わない） */
  readonly dirs: Readonly<Record<Limb, Vec3>>;
}

/** 混ぜた結果（毎フレーム書き換える） */
export interface PoseState {
  bend: number;
  roll: number;
  twist: number;
  pelvis: number;
  headPitch: number;
  headRoll: number;
  drop: number;
  back: number;
  readonly dirs: Record<Limb, Vector3>;
}

const SCALARS = [
  'bend',
  'roll',
  'twist',
  'pelvis',
  'headPitch',
  'headRoll',
  'drop',
  'back',
] as const;

/** 左右の腕と脚を入れ替え、X を反転する（右向きの姿勢から左向きを作る） */
export function mirrorPose(p: Pose): Pose {
  const swap = (l: Limb): Limb =>
    (l.endsWith('L') ? `${l.slice(0, -1)}R` : `${l.slice(0, -1)}L`) as Limb;
  const dirs = {} as Record<Limb, Vec3>;
  for (const l of LIMBS) {
    const [x, y, z] = p.dirs[swap(l)];
    dirs[l] = [-x, y, z];
  }
  return { ...p, roll: -p.roll, twist: -p.twist, headRoll: -p.headRoll, dirs };
}

/** 左右対称の腕と脚（L の向きを書き、R は X を反転する） */
function sym(d: {
  upperArm: Vec3;
  lowerArm: Vec3;
  upperLeg: Vec3;
  lowerLeg: Vec3;
  foot: Vec3;
}): Record<Limb, Vec3> {
  const m = ([x, y, z]: Vec3): Vec3 => [-x, y, z];
  return {
    UpperArmL: d.upperArm,
    LowerArmL: d.lowerArm,
    UpperArmR: m(d.upperArm),
    LowerArmR: m(d.lowerArm),
    UpperLegL: d.upperLeg,
    LowerLegL: d.lowerLeg,
    FootL: d.foot,
    UpperLegR: m(d.upperLeg),
    LowerLegR: m(d.lowerLeg),
    FootR: m(d.foot),
  };
}

const ZERO = {
  bend: 0,
  roll: 0,
  twist: 0,
  pelvis: 0,
  headPitch: 0,
  headRoll: 0,
  drop: 0,
  back: 0,
} as const;

/** 基本の座った姿勢：背もたれに少し寄りかかり、ひざを曲げて脚を前へ、両手でソリの左右の縁をつかむ */
export const SIT: Pose = {
  ...ZERO,
  bend: 0.05,
  pelvis: -0.1,
  headPitch: 0.05,
  drop: 0.17,
  back: 0,
  dirs: sym({
    upperArm: [-0.55, -0.8, 0],
    lowerArm: [-0.35, -0.8, -0.35],
    upperLeg: [-0.1, 0.05, -1],
    lowerLeg: [-0.03, -0.9, -0.4],
    foot: [0, -0.3, -1],
  }),
};

/** 右へ曲がるときの腕と脚（上体の傾きは rider.leanRoll で足す）。内側（右）の手を縁に寄せ、外側の腕を伸ばす */
export const LEAN_RIGHT: Pose = {
  ...SIT,
  twist: 0.1,
  dirs: {
    ...SIT.dirs,
    UpperArmL: [-0.85, -0.5, 0.05],
    LowerArmL: [-0.85, -0.45, -0.25],
    UpperArmR: [0.3, -0.93, 0.1],
    LowerArmR: [0.25, -0.75, -0.6],
    UpperLegL: [0, 0.22, -1],
    UpperLegR: [-0.05, 0.25, -1],
  },
};

/** 右への急旋回（傾きとひねりは rider.sharpRoll、sharpTwist で足す）。外側（左）の腕を大きく広げて支える */
export const SHARP_RIGHT: Pose = {
  ...SIT,
  twist: 0.1,
  headRoll: -0.1,
  dirs: {
    ...SIT.dirs,
    UpperArmL: [-0.9, -0.05, 0.35],
    LowerArmL: [-0.9, 0.25, 0.25],
    UpperArmR: [0.25, -0.95, -0.1],
    LowerArmR: [0.15, -0.8, -0.55],
    UpperLegL: [0.12, 0.25, -1],
    LowerLegL: [0.1, -0.75, -0.65],
    UpperLegR: [0.1, 0.3, -1],
    LowerLegR: [0.05, -0.75, -0.65],
  },
};

/** ブースト：前かがみ（rider.tuck で足す）で身を低くし、ひじを曲げて前の縁をつかむ */
export const TUCK: Pose = {
  ...SIT,
  headPitch: -0.3,
  drop: SIT.drop + 0.02,
  dirs: {
    ...SIT.dirs,
    ...pick(
      sym({
        upperArm: [-0.3, -0.55, -0.78],
        lowerArm: [-0.1, -0.6, -0.8],
        upperLeg: [-0.12, 0.22, -1],
        lowerLeg: [-0.04, -0.8, -0.6],
        foot: [0, -0.2, -1],
      }),
      ['UpperArmL', 'LowerArmL', 'UpperArmR', 'LowerArmR'],
    ),
  },
};

/** 空中：両腕を横へ広げ、脚を少し伸ばし、少し反る */
export const AIR: Pose = {
  ...SIT,
  bend: -0.05,
  headPitch: -0.1,
  drop: SIT.drop - 0.02,
  dirs: sym({
    upperArm: [-0.92, 0.3, 0.1],
    lowerArm: [-0.85, 0.5, -0.1],
    upperLeg: [-0.15, 0.1, -1],
    lowerLeg: [-0.05, -0.45, -0.9],
    foot: [0, 0, -1],
  }),
};

/** ゴールの後（1位）：両腕を上げて大喜び */
export const CHEER: Pose = {
  ...SIT,
  bend: -0.15,
  headPitch: -0.25,
  dirs: {
    ...SIT.dirs,
    ...pick(
      sym({
        upperArm: [-0.4, 0.92, 0],
        lowerArm: [-0.2, 1, -0.1],
        upperLeg: [0, 0, 0],
        lowerLeg: [0, 0, 0],
        foot: [0, 0, 0],
      }),
      ['UpperArmL', 'LowerArmL', 'UpperArmR', 'LowerArmR'],
    ),
  },
};

/** ゴールの後（2〜3位）：右腕を上げて片手ガッツポーズ（007 REQ-FLOW-04） */
export const GOAL_GOOD: Pose = {
  ...SIT,
  bend: -0.06,
  twist: 0.14,
  headPitch: -0.14,
  dirs: {
    ...SIT.dirs,
    UpperArmR: [0.45, 0.85, -0.15],
    LowerArmR: [0.2, 0.96, -0.15],
    UpperArmL: [-0.35, -0.82, -0.35],
    LowerArmL: [-0.15, -0.72, -0.65],
  },
};

/** ゴールの後（最下位）：肩を落として前へうなだれる（007 REQ-FLOW-04） */
export const GOAL_DEFEAT: Pose = {
  ...SIT,
  bend: 0.48,
  headPitch: 0.52,
  drop: SIT.drop + 0.05,
  dirs: {
    ...SIT.dirs,
    ...pick(
      sym({
        upperArm: [-0.2, -0.95, -0.22],
        lowerArm: [-0.1, -0.88, -0.45],
        upperLeg: [0, 0, 0],
        lowerLeg: [0, 0, 0],
        foot: [0, 0, 0],
      }),
      ['UpperArmL', 'LowerArmL', 'UpperArmR', 'LowerArmR'],
    ),
  },
};

export type GoalMood = 'win' | 'good' | 'defeat';

/** 最終順位からゴール時のムードを決める（007 REQ-FLOW-04） */
export function goalMoodFor(place: number | undefined, totalRacers: number | undefined): GoalMood {
  if (place === undefined || place <= 1) return 'win';
  if (totalRacers !== undefined && totalRacers > 1 && place >= totalRacers) return 'defeat';
  return 'good';
}

/**
 * ニアミスの回避（右へ避ける。障害物は左。REQ-SLED-28）：腰を落として前へかがみ、
 * 障害物の側（左）の腕を高く掲げ、上体を障害物のほうへひねって見送る。
 * 右手は縁をつかんで体を支え、脚は避ける側（右）へ寄せる。上体の傾きは rider.dodgeRoll で足す
 */
export const DODGE_RIGHT: Pose = {
  ...SIT,
  bend: 0.22,
  twist: -0.3,
  pelvis: -0.05,
  headPitch: -0.08,
  headRoll: 0.15,
  drop: SIT.drop + 0.04,
  dirs: {
    ...SIT.dirs,
    UpperArmL: [-0.6, 0.75, 0.25],
    LowerArmL: [-0.35, 0.93, 0.1],
    UpperArmR: [0.3, -0.92, 0.15],
    LowerArmR: [0.2, -0.85, -0.45],
    UpperLegL: [0.25, 0.25, -1],
    LowerLegL: [0.15, -0.75, -0.65],
    UpperLegR: [0.3, 0.2, -1],
    LowerLegR: [0.2, -0.75, -0.6],
  },
};

/** 四つん這いで、体全体を前へ倒す角度（rad。007 REQ-FLOW-01）。肩が腰より少し高くなる */
export const CRAWL_PITCH = 1.33;

/** 体を前へ CRAWL_PITCH だけ倒したときに、ワールドで d を向く乗り手の空間の向き */
function unpitch([x, y, z]: Vec3): Vec3 {
  const c = Math.cos(CRAWL_PITCH);
  const s = Math.sin(CRAWL_PITCH);
  return [x, y * c - z * s, y * s + z * c];
}

/**
 * タイトルの四つん這い（007 REQ-FLOW-01）。体全体を X 軸まわりに −CRAWL_PITCH 回して前へ倒して使う。
 * 腕と脚の向きは、倒したあとのワールドで書いて乗り手の空間に戻す：
 * 太ももと腕は真下（ひざと手を地面に着く）、すねと足は後ろへ寝かせる。頭を上げて前を見る
 */
export const CRAWL: Pose = {
  ...ZERO,
  bend: -0.08,
  headPitch: -1.05,
  dirs: sym({
    upperArm: unpitch([-0.12, -1, -0.12]),
    lowerArm: unpitch([-0.04, -1, -0.06]),
    upperLeg: unpitch([-0.1, -1, 0.04]),
    lowerLeg: unpitch([0, -0.06, 1]),
    foot: unpitch([0, 0.15, 1]),
  }),
};

/** 1 つの姿勢をそのまま out に写す（混ぜない） */
export function poseInto(p: Pose, out: PoseState): PoseState {
  for (const k of SCALARS) out[k] = p[k];
  for (const l of LIMBS) out.dirs[l].set(...p.dirs[l]).normalize();
  return out;
}

function pick(d: Record<Limb, Vec3>, keys: readonly Limb[]): Partial<Record<Limb, Vec3>> {
  const out: Partial<Record<Limb, Vec3>> = {};
  for (const k of keys) out[k] = d[k];
  return out;
}

const LEAN_LEFT = mirrorPose(LEAN_RIGHT);
const SHARP_LEFT = mirrorPose(SHARP_RIGHT);
const DODGE_LEFT = mirrorPose(DODGE_RIGHT);

/** 姿勢ごとの重み。lean と sharp は向き付き（右が正、−1..1） */
export interface PoseWeights {
  lean: number;
  sharp: number;
  tuck: number;
  air: number;
  cheer: number;
  /** 2〜3位ゴールの片手ガッツポーズ（007 REQ-FLOW-04） */
  good?: number;
  /** 最下位ゴールのうなだれ（007 REQ-FLOW-04） */
  defeat?: number;
  /** ニアミスの回避（避ける向き付き。右が正。REQ-SLED-28） */
  dodge: number;
}

export function createPoseState(): PoseState {
  const dirs = {} as Record<Limb, Vector3>;
  for (const l of LIMBS) dirs[l] = new Vector3();
  return { ...ZERO, dirs };
}

/**
 * 姿勢を混ぜる：基本の座った姿勢に、ほかの姿勢との差を重みで足す。向きは最後に正規化する。
 * 空中とゴールの後は、操作の姿勢（lean、sharp、tuck）を弱める
 */
export function blendPose(w: PoseWeights, out: PoseState): PoseState {
  const goalW = Math.min(1, w.cheer + (w.good ?? 0) + (w.defeat ?? 0));
  const quiet = 1 - Math.min(1, Math.max(w.air, goalW));
  // 回避の姿勢の間は、曲がる姿勢を弱めて崩さない
  const dodge = Math.min(1, Math.abs(w.dodge)) * quiet;
  const steer = quiet * (1 - dodge);
  const parts: [Pose, number][] = [
    [w.lean >= 0 ? LEAN_RIGHT : LEAN_LEFT, Math.abs(w.lean) * steer],
    [w.sharp >= 0 ? SHARP_RIGHT : SHARP_LEFT, Math.abs(w.sharp) * steer],
    [w.dodge >= 0 ? DODGE_RIGHT : DODGE_LEFT, dodge],
    [TUCK, w.tuck * quiet],
    [AIR, w.air],
    [CHEER, w.cheer],
    [GOAL_GOOD, w.good ?? 0],
    [GOAL_DEFEAT, w.defeat ?? 0],
  ];
  for (const k of SCALARS) {
    let v = SIT[k];
    for (const [p, k2] of parts) v += (p[k] - SIT[k]) * k2;
    out[k] = v;
  }
  for (const l of LIMBS) {
    const base = SIT.dirs[l];
    const d = out.dirs[l].set(base[0], base[1], base[2]).normalize();
    const bx = d.x;
    const by = d.y;
    const bz = d.z;
    for (const [p, k2] of parts) {
      if (k2 === 0) continue;
      const [x, y, z] = p.dirs[l];
      const n = Math.hypot(x, y, z) || 1;
      d.x += (x / n - bx) * k2;
      d.y += (y / n - by) * k2;
      d.z += (z / n - bz) * k2;
    }
    if (d.lengthSq() < 1e-8) d.set(bx, by, bz);
    d.normalize();
  }
  return out;
}

// ---------------------------------------------------------------- 動き（重みの追従と反動）

/** 姿勢を決めるための状態（描画が sim から作る） */
export interface RiderInput {
  /** 横の速さ（m/s。右が正） */
  readonly vx: number;
  /** 横の速さの上限（sled.maxLateralSpeed） */
  readonly maxVx: number;
  /** 急旋回の向き（地上で急旋回中のときだけ ±1） */
  readonly sharp: -1 | 0 | 1;
  readonly boosting: boolean;
  readonly airborne: boolean;
  /** ゴールした後か */
  readonly finished: boolean;
  /** ゴール時の順位（1..totalRacers。007 REQ-FLOW-04） */
  readonly finishPlace?: number;
  readonly totalRacers?: number;
  /** 速さの割合（0..1） */
  readonly speedRatio: number;
}

export interface Spring {
  value: number;
  velocity: number;
}

export interface RiderMotion {
  readonly weights: PoseWeights;
  /** 横の加速度による上体の揺れ（rad） */
  readonly sway: Spring;
  /** 前後の反動（rad。前が正） */
  readonly pitch: Spring;
  /** 身をすくめる横の反動（rad。右が正） */
  readonly flinch: Spring;
  prevVx: number | null;
  /** 回避の姿勢の向き（避ける向き。右が正）と、保つ残り時間（実時間、s。REQ-SLED-28） */
  dodgeDir: number;
  dodgeTime: number;
  /** 浮いている時間（s） */
  airTime: number;
  wasAirborne: boolean;
  clock: number;
}

export function createRiderMotion(): RiderMotion {
  return {
    weights: { lean: 0, sharp: 0, tuck: 0, air: 0, cheer: 0, good: 0, defeat: 0, dodge: 0 },
    dodgeDir: 0,
    dodgeTime: 0,
    sway: { value: 0, velocity: 0 },
    pitch: { value: 0, velocity: 0 },
    flinch: { value: 0, velocity: 0 },
    prevVx: null,
    airTime: 0,
    wasAirborne: false,
    clock: 0,
  };
}

/** 状態から決まる姿勢の重みの目標（REQ-SLED-24〜26） */
export function poseTargets(input: RiderInput, out: PoseWeights): PoseWeights {
  const maxVx = Math.max(input.maxVx, 1e-3);
  out.lean = Math.min(1, Math.max(-1, input.vx / maxVx));
  out.sharp = input.airborne ? 0 : input.sharp;
  out.tuck = input.boosting ? 1 : 0;
  out.air = input.airborne ? 1 : 0;
  if (input.finished) {
    const mood = goalMoodFor(input.finishPlace, input.totalRacers);
    out.cheer = mood === 'win' ? 1 : 0;
    out.good = mood === 'good' ? 1 : 0;
    out.defeat = mood === 'defeat' ? 1 : 0;
  } else {
    out.cheer = 0;
    out.good = 0;
    out.defeat = 0;
  }
  out.dodge = 0;
  return out;
}

const SWAY_MAX = 0.35;
const SUBSTEP = 1 / 120;

/** 減衰振動のばねを target へ進める（大きな dt でも発散しないよう細かく刻む） */
export function stepSpring(
  s: Spring,
  target: number,
  dt: number,
  freq: number,
  damping: number,
): void {
  const steps = Math.max(1, Math.ceil(dt / SUBSTEP));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const acc = freq * freq * (target - s.value) - 2 * damping * freq * s.velocity;
    s.velocity += acc * h;
    s.value += s.velocity * h;
  }
}

const targetsTmp: PoseWeights = {
  lean: 0,
  sharp: 0,
  tuck: 0,
  air: 0,
  cheer: 0,
  good: 0,
  defeat: 0,
  dodge: 0,
};

/** 描画フレームごとに呼ぶ。dt は実時間（s） */
export function stepRiderMotion(
  m: RiderMotion,
  input: RiderInput,
  dt: number,
  t: RiderTuning,
): void {
  if (!(dt > 0)) return;
  m.clock += dt;
  // 重みを時定数で目標へ（REQ-SLED-27。フレームの刻みによらない）
  const target = poseTargets(input, targetsTmp);
  const k = 1 - Math.exp(-dt / Math.max(t.blendTime, 1e-3));
  const w = m.weights;
  w.lean += (target.lean - w.lean) * k;
  w.sharp += (target.sharp - w.sharp) * k;
  w.tuck += (target.tuck - w.tuck) * k;
  w.air += (target.air - w.air) * k;
  w.cheer += (target.cheer - w.cheer) * k;
  w.good = (w.good ?? 0) + ((target.good ?? 0) - (w.good ?? 0)) * k;
  w.defeat = (w.defeat ?? 0) + ((target.defeat ?? 0) - (w.defeat ?? 0)) * k;
  // 回避の姿勢：素早く入り、保ってから、なめらかに戻る（REQ-SLED-28）。浮いている間とゴールの後はとらない
  if (input.airborne || input.finished) m.dodgeTime = 0;
  const holding = m.dodgeTime > 0;
  m.dodgeTime = Math.max(m.dodgeTime - dt, 0);
  const dodgeTo = holding ? m.dodgeDir : 0;
  const dodgeTau = holding ? t.dodgeIn : t.dodgeOut;
  w.dodge += (dodgeTo - w.dodge) * (1 - Math.exp(-dt / Math.max(dodgeTau, 1e-3)));

  // 横の加速度で上体が慣性で外へ振られる（REQ-SLED-24）
  const accel = m.prevVx === null ? 0 : (input.vx - m.prevVx) / dt;
  m.prevVx = input.vx;
  const swayTo = Math.min(SWAY_MAX, Math.max(-SWAY_MAX, -accel * t.swayPerAccel));
  stepSpring(m.sway, swayTo, dt, t.springFreq, t.springDamping);
  stepSpring(m.pitch, 0, dt, t.springFreq, t.springDamping);
  stepSpring(m.flinch, 0, dt, t.springFreq, t.springDamping);

  if (input.airborne) m.airTime += dt;
  else if (!m.wasAirborne) m.airTime = 0;
  m.wasAirborne = input.airborne;
}

/** 着地の強さ（0.25..1）。浮いていた時間が長いほど強い */
export function landStrength(airTime: number): number {
  return Math.min(1, Math.max(0.25, airTime / 0.9));
}

export type RiderKick =
  | { readonly kind: 'crash' }
  | { readonly kind: 'land' }
  | { readonly kind: 'jump' }
  /** side は障害物の側（右が正） */
  | { readonly kind: 'nearMiss'; readonly side: number };

/** 出来事による反動（REQ-SLED-25）。ばねに速度を与える */
export function kickRider(m: RiderMotion, kick: RiderKick, t: RiderTuning): void {
  switch (kick.kind) {
    case 'crash':
      m.pitch.velocity += t.crashPitch;
      break;
    case 'land':
      m.pitch.velocity += t.landDip * landStrength(m.airTime);
      m.airTime = 0;
      break;
    case 'jump':
      m.pitch.velocity -= t.landDip * 0.4;
      break;
    case 'nearMiss': {
      const away = -Math.sign(kick.side);
      m.flinch.velocity += away * t.flinchRoll;
      // 障害物と反対の側へ避ける専用の姿勢（REQ-SLED-28）
      if (away !== 0) {
        m.dodgeDir = away;
        m.dodgeTime = t.dodgeHold;
      }
      break;
    }
  }
}

/** 重みと反動から、この瞬間の姿勢を作る */
export function composePose(
  m: RiderMotion,
  t: RiderTuning,
  speedRatio: number,
  out: PoseState,
): PoseState {
  const w = m.weights;
  blendPose(w, out);
  const goodW = w.good ?? 0;
  const defeatW = w.defeat ?? 0;
  const goalW = Math.min(1, w.cheer + goodW + defeatW);
  const quiet = 1 - Math.min(1, Math.max(w.air, goalW));
  const dodge = Math.max(-1, Math.min(1, w.dodge)) * quiet;
  const steer = quiet * (1 - Math.abs(dodge));
  const lean = w.lean * steer;
  const sharp = w.sharp * steer;
  const tuck = w.tuck * quiet;
  // 雪の凹凸で細かく揺れる（速いほど大きい。浮いている間は揺れない）
  const c = m.clock * Math.PI * 2;
  const ground = 1 - w.air;
  const shake = t.shake * Math.min(1, Math.max(0, speedRatio)) * ground;
  const shakeA = shake * (Math.sin(c * 11) + 0.6 * Math.sin(c * 17 + 1)) * 0.625;
  const shakeB = shake * (Math.sin(c * 13 + 2) + 0.5 * Math.sin(c * 19)) * 0.5;

  const rollAdd =
    lean * t.leanRoll + sharp * t.sharpRoll + dodge * t.dodgeRoll + m.sway.value + m.flinch.value;
  out.roll += rollAdd + shakeB;
  out.twist += sharp * t.sharpTwist;
  const bendAdd = tuck * t.tuck + m.pitch.value;
  out.bend += bendAdd + shakeA;
  // 頭は傾きを少し打ち消して、前を見続ける
  out.headRoll -= rollAdd * 0.5;
  out.headPitch -= tuck * t.tuck * 0.6 + Math.max(0, m.pitch.value) * 0.3;
  // 前へつんのめる・沈み込むときは腰も少し下がる
  out.drop += Math.max(0, m.pitch.value) * 0.06;
  // ゴール後の順位に応じた躍動アニメーション（007 REQ-FLOW-04）
  if (w.cheer > 0.05) {
    out.roll += Math.sin(m.clock * 7.5) * 0.14 * w.cheer;
    out.bend += Math.sin(m.clock * 15) * 0.05 * w.cheer;
  }
  if (goodW > 0.05) {
    out.headPitch += Math.sin(m.clock * 5.0) * 0.08 * goodW;
  }
  if (defeatW > 0.05) {
    out.twist += Math.sin(m.clock * 2.2) * 0.12 * defeatW;
    out.headRoll += Math.sin(m.clock * 2.2) * 0.14 * defeatW;
  }
  return out;
}

// ---------------------------------------------------------------- 骨格

/** 骨の名前の正規化（GLTFLoader は「.」などを取り除く） */
function key(name: string): string {
  return name.replace(/[^A-Za-z0-9]/g, '');
}

const TORSO = ['Hips', 'Spine', 'Chest', 'Neck', 'Head'] as const;
const OTHERS = ['ShoulderL', 'ShoulderR'] as const;
type BoneName = (typeof TORSO)[number] | (typeof OTHERS)[number] | Limb;
const ALL: readonly BoneName[] = [...TORSO, ...OTHERS, ...LIMBS];

interface BoneBind {
  readonly bone: Object3D;
  /** 元のローカルの回転 */
  readonly local: Quaternion;
  /** 元の向き（乗り手の空間） */
  readonly world: Quaternion;
  /** 元の骨の向き（ローカル +Y を乗り手の空間で） */
  readonly dir: Vector3;
}

export interface RiderRig {
  readonly bones: Readonly<Record<BoneName, BoneBind>>;
  /** Hips の親の向き（乗り手の空間）と、Hips の元の位置 */
  readonly hipsParent: Quaternion;
  readonly hipsPos: Vector3;
}

/** 付け直す範囲（乗り手の空間。m）。Head の関節より上で、この幅の内側の、後頭部（この奥行きより後ろ） */
const HEAD_HALF_WIDTH = 0.12;
const HEAD_BACK_Z = 0.02;
const FACE_FIXED = 'faceWeightsFixed';

/**
 * 後頭部（フードの内側の後ろの面）の頂点を Head の骨だけに重み 1 で付け直す（002 design「顔の骨の重み」。REQ-SLED-23）。
 * 届いた glb ではここが Head と Neck にまたがっていて、首に対して頭を上げると首に残されて前へ押し出され、
 * 暗い内側の面が顔（目の辺り）から突き抜けて、黒い目玉がずれたように見える。
 * 頂点のデータは複製で共有するので、1 回だけ直す。直した頂点の数を返す
 */
export function fixFaceWeights(root: Object3D): number {
  let fixed = 0;
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const g = mesh.geometry;
    if (g.userData[FACE_FIXED]) return;
    const head = mesh.skeleton.bones.findIndex((b) => key(b.name) === 'Head');
    const index = g.getAttribute('skinIndex');
    const weight = g.getAttribute('skinWeight');
    const pos = g.getAttribute('position');
    if (head < 0 || !index || !weight || !pos) return;
    // 乗り手の空間（root）で判定する。Head の関節の高さと、頂点の位置
    const headBone = mesh.skeleton.bones[head];
    if (!headBone) return;
    const toRoot = new Matrix4().copy(root.matrixWorld).invert();
    const headY = headBone.getWorldPosition(new Vector3()).applyMatrix4(toRoot).y;
    const meshToRoot = toRoot.multiply(mesh.matrixWorld);
    const v = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(meshToRoot);
      if (v.y <= headY || Math.abs(v.x) >= HEAD_HALF_WIDTH || v.z <= HEAD_BACK_Z) continue;
      index.setXYZW(i, head, 0, 0, 0);
      weight.setXYZW(i, 1, 0, 0, 0);
      fixed++;
    }
    index.needsUpdate = true;
    weight.needsUpdate = true;
    g.userData[FACE_FIXED] = true;
  });
  return fixed;
}

/** glTF のシーン（乗り手の原点）から骨を探し、元の姿勢を覚える。骨が足りなければ null */
export function createRiderRig(root: Object3D): RiderRig | null {
  const found = new Map<string, Object3D>();
  root.traverse((o) => {
    if ((o as { isBone?: boolean }).isBone) found.set(key(o.name), o);
  });
  root.updateMatrixWorld(true);
  const rootInv = root.getWorldQuaternion(new Quaternion()).invert();
  const bones = {} as Record<BoneName, BoneBind>;
  for (const name of ALL) {
    const bone = found.get(name);
    if (!bone) return null;
    const world = rootInv.clone().multiply(bone.getWorldQuaternion(new Quaternion()));
    bones[name] = {
      bone,
      local: bone.quaternion.clone(),
      world,
      dir: new Vector3(0, 1, 0).applyQuaternion(world),
    };
  }
  // 顔の重みを直す（骨がそろっているときだけ）
  fixFaceWeights(root);
  const hips = bones.Hips.bone;
  const hipsParent = hips.parent
    ? rootInv.clone().multiply(hips.parent.getWorldQuaternion(new Quaternion()))
    : new Quaternion();
  return { bones, hipsParent, hipsPos: hips.position.clone() };
}

/** 骨の回転を元に戻す */
export function resetRig(rig: RiderRig): void {
  for (const name of ALL) {
    const b = rig.bones[name];
    b.bone.quaternion.copy(b.local);
  }
  rig.bones.Hips.bone.position.copy(rig.hipsPos);
}

const AX = new Vector3(1, 0, 0);
const AY = new Vector3(0, 1, 0);
const AZ = new Vector3(0, 0, 1);
const qa = new Quaternion();
const qb = new Quaternion();
const qc = new Quaternion();
const tmp = new Quaternion();
const inc = new Quaternion();
const tmpV = new Vector3();

/** 乗り手の空間の回転（ひねり → 曲げ → 傾き の順）。正の向きは Pose の説明のとおり */
function torsoRot(bend: number, roll: number, twist: number, out: Quaternion): Quaternion {
  qa.setFromAxisAngle(AY, -twist);
  qb.setFromAxisAngle(AX, -bend);
  qc.setFromAxisAngle(AZ, -roll);
  return out.copy(qa).multiply(qb).multiply(qc);
}

/** 体幹の回転の配分（腰、背骨、胸、首、頭） */
const SHARE = {
  Hips: { bend: 0, roll: 0.15, twist: 0.2 },
  Spine: { bend: 0.5, roll: 0.45, twist: 0.4 },
  Chest: { bend: 0.5, roll: 0.4, twist: 0.4 },
} as const;

const cHips = new Quaternion();
const cSpine = new Quaternion();
const cChest = new Quaternion();
const cNeck = new Quaternion();
const cHead = new Quaternion();
const wHips = new Quaternion();
const wSpine = new Quaternion();
const wChest = new Quaternion();
const wNeck = new Quaternion();
const wHead = new Quaternion();
const wShoulder = new Quaternion();
const wUpper = new Quaternion();
const wLower = new Quaternion();
const wFoot = new Quaternion();

/** world の骨を、親の向き parent の下のローカルの回転にして骨に書く */
function setLocal(b: BoneBind, parent: Quaternion, world: Quaternion): void {
  b.bone.quaternion.copy(tmp.copy(parent).invert().multiply(world));
}

/** F · S(元の向き → d) · W0 */
function aimed(b: BoneBind, frame: Quaternion, d: Vector3, out: Quaternion): Quaternion {
  tmp.setFromUnitVectors(b.dir, tmpV.copy(d).normalize());
  return out.copy(frame).multiply(tmp).multiply(b.world);
}

/** 姿勢を骨に書く（REQ-SLED-23） */
export function applyPose(rig: RiderRig, p: PoseState): void {
  const B = rig.bones;
  // 体幹：根元から順に、乗り手の空間の回転を重ねる
  torsoRot(
    SHARE.Hips.bend * p.bend + p.pelvis,
    SHARE.Hips.roll * p.roll,
    SHARE.Hips.twist * p.twist,
    cHips,
  );
  wHips.copy(cHips).multiply(B.Hips.world);
  setLocal(B.Hips, rig.hipsParent, wHips);

  cSpine
    .copy(cHips)
    .multiply(
      torsoRot(
        SHARE.Spine.bend * p.bend,
        SHARE.Spine.roll * p.roll,
        SHARE.Spine.twist * p.twist,
        inc,
      ),
    );
  wSpine.copy(cSpine).multiply(B.Spine.world);
  setLocal(B.Spine, wHips, wSpine);

  cChest
    .copy(cSpine)
    .multiply(
      torsoRot(
        SHARE.Chest.bend * p.bend,
        SHARE.Chest.roll * p.roll,
        SHARE.Chest.twist * p.twist,
        inc,
      ),
    );
  wChest.copy(cChest).multiply(B.Chest.world);
  setLocal(B.Chest, wSpine, wChest);

  cNeck.copy(cChest).multiply(torsoRot(p.headPitch * 0.5, p.headRoll * 0.5, 0, inc));
  wNeck.copy(cNeck).multiply(B.Neck.world);
  setLocal(B.Neck, wChest, wNeck);

  cHead.copy(cNeck).multiply(torsoRot(p.headPitch * 0.5, p.headRoll * 0.5, 0, inc));
  wHead.copy(cHead).multiply(B.Head.world);
  setLocal(B.Head, wNeck, wHead);

  // 腕：胸の回転についていく。肩は元の相対の向きのまま
  for (const side of ['L', 'R'] as const) {
    const sh = B[`Shoulder${side}`];
    sh.bone.quaternion.copy(sh.local);
    wShoulder.copy(cChest).multiply(sh.world);
    const ua = B[`UpperArm${side}`];
    aimed(ua, cChest, p.dirs[`UpperArm${side}`], wUpper);
    setLocal(ua, wShoulder, wUpper);
    const la = B[`LowerArm${side}`];
    aimed(la, cChest, p.dirs[`LowerArm${side}`], wLower);
    setLocal(la, wUpper, wLower);
  }
  // 脚：腰の回転についていく
  for (const side of ['L', 'R'] as const) {
    const ul = B[`UpperLeg${side}`];
    aimed(ul, cHips, p.dirs[`UpperLeg${side}`], wUpper);
    setLocal(ul, wHips, wUpper);
    const ll = B[`LowerLeg${side}`];
    aimed(ll, cHips, p.dirs[`LowerLeg${side}`], wLower);
    setLocal(ll, wUpper, wLower);
    const ft = B[`Foot${side}`];
    aimed(ft, cHips, p.dirs[`Foot${side}`], wFoot);
    setLocal(ft, wLower, wFoot);
  }
  // 腰の位置（乗り手の空間で下げて、後ろへずらす）
  tmpV.set(0, -p.drop, p.back).applyQuaternion(tmp.copy(rig.hipsParent).invert());
  B.Hips.bone.position.copy(rig.hipsPos).add(tmpV);
}
