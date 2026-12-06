import type { GoalTuning, Vec3Tuple } from '../../config/tuning.ts';
import { goalMoodFor } from '../game/riderPose.ts';

/** ゴール演出のカメラ姿勢（ソリの位置からの道に沿った相対座標: [ds 前方, dx 右, dy 上]） */
export interface GoalCameraPose {
  readonly eye: Vec3Tuple;
  readonly look: Vec3Tuple;
  readonly fov: number;
}

const smoothstep = (x: number): number => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/**
 * ゴール専用のカメラワーク（007 REQ-FLOW-04）。
 * ゴール直後（t=0）は通常の後方追従カメラ位置から始まり、ソリの側面を円弧状に回り込んで
 * 順位に応じた斜め前アングルで乗り手とソリを映す。リザルト画面の裏側でもゆっくり揺れ続ける。
 */
export function goalCameraPose(
  t: number,
  place: number,
  totalRacers: number,
  baseFov: number,
  g: GoalTuning,
): GoalCameraPose {
  const c = g.camera;
  const elapsed = Math.max(t, 0);
  // 後方（π）から斜め前へ滑らかに回り込む
  const swing = smoothstep(elapsed / c.swingTime);
  // 回り込み後はゆっくり左右に揺らして生きた画にする
  const orbit = Math.max(elapsed - c.swayDelay, 0);
  const swayAngle = Math.sin(orbit * c.swaySpeed) * c.swayAmp * smoothstep(orbit / c.swayRamp);
  const shot = g[goalMoodFor(place, totalRacers)];

  // 極座標（angle: 0 が真正面、+が右側、π が真後ろ）
  const angle = lerp(Math.PI, shot.angle + swayAngle, swing);
  const radius = lerp(c.startRadius, shot.radius, swing);
  return {
    eye: [
      Math.cos(angle) * radius,
      Math.sin(angle) * radius,
      lerp(c.startHeight, shot.height, swing),
    ],
    look: [lerp(c.startLookAhead, c.lookAhead, swing), 0, lerp(c.startLookY, shot.lookY, swing)],
    fov: lerp(baseFov, shot.fov, swing),
  };
}
