import type { Vec3Tuple } from '../../config/tuning.ts';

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
): GoalCameraPose {
  const elapsed = Math.max(t, 0);
  // 0..1.35s で後方（π）から斜め前へ滑らかに回り込む
  const swing = smoothstep(elapsed / 1.35);
  // 回り込み後はゆっくり左右に揺らして生きた画にする
  const orbit = Math.max(elapsed - 1.2, 0);
  const swayAngle = Math.sin(orbit * 0.85) * 0.16 * smoothstep(orbit / 0.8);

  const isWin = place <= 1;
  const isLast = totalRacers > 1 && place >= totalRacers;

  // 目標の極座標（angle: 0 が真正面、+が右側、π が真後ろ）
  const targetAngle = (isWin ? 0.52 : isLast ? 0.62 : 0.56) + swayAngle;
  const targetRadius = isWin ? 3.8 : isLast ? 5.2 : 4.3;
  const targetHeight = isWin ? 1.12 : isLast ? 2.25 : 1.52;
  const targetFov = isWin ? 44 : isLast ? 55 : 50;
  const targetLookY = isWin ? 0.88 : isLast ? 0.65 : 0.82;

  const angle = lerp(Math.PI, targetAngle, swing);
  const radius = lerp(5.5, targetRadius, swing);
  const ds = Math.cos(angle) * radius;
  const dx = Math.sin(angle) * radius;
  const dy = lerp(2.3, targetHeight, swing);

  const lookDs = lerp(8.0, 0.15, swing);
  const lookDy = lerp(0.9, targetLookY, swing);

  return {
    eye: [ds, dx, dy],
    look: [lookDs, 0, lookDy],
    fov: lerp(baseFov, targetFov, swing),
  };
}
