/**
 * 上から見た（XZ 平面の）当たり判定（005 design）。
 * 前後方向は距離 d（m）で表す。
 */

/** 中心と半分の大きさで表した矩形 */
export interface Rect {
  readonly x: number;
  readonly d: number;
  readonly halfW: number;
  readonly halfD: number;
}

/** 区間 [a0, a1] と [b0, b1] が重なるか（端が接するだけなら重ならない） */
export function overlaps1D(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 && b0 < a1;
}

/**
 * ソリの掃引矩形（前ステップから今のステップまでに通った範囲）と、矩形が重なるか（REQ-OBS-01, 02）。
 * ソリは横は今の位置、前後は [prevDistance - halfD, distance + halfD] とする。
 */
export function sweptOverlaps(
  sledX: number,
  sledHalfW: number,
  prevDistance: number,
  distance: number,
  sledHalfD: number,
  r: Rect,
): boolean {
  return (
    overlaps1D(sledX - sledHalfW, sledX + sledHalfW, r.x - r.halfW, r.x + r.halfW) &&
    overlaps1D(
      Math.min(prevDistance, distance) - sledHalfD,
      Math.max(prevDistance, distance) + sledHalfD,
      r.d - r.halfD,
      r.d + r.halfD,
    )
  );
}

/** 矩形と点の最短距離 */
export function distanceRectPoint(r: Rect, px: number, pd: number): number {
  const dx = Math.max(Math.abs(px - r.x) - r.halfW, 0);
  const dd = Math.max(Math.abs(pd - r.d) - r.halfD, 0);
  return Math.hypot(dx, dd);
}

/**
 * ソリの掃引範囲と円（取得物の球を上から見たもの）が重なるか（REQ-OBS-05）。
 * 掃引範囲は前後に伸ばした矩形として扱う。
 */
export function sweptTouchesCircle(
  sledX: number,
  sledHalfW: number,
  prevDistance: number,
  distance: number,
  sledHalfD: number,
  cx: number,
  cd: number,
  radius: number,
): boolean {
  const lo = Math.min(prevDistance, distance) - sledHalfD;
  const hi = Math.max(prevDistance, distance) + sledHalfD;
  const rect: Rect = { x: sledX, d: (lo + hi) / 2, halfW: sledHalfW, halfD: (hi - lo) / 2 };
  return distanceRectPoint(rect, cx, cd) <= radius;
}
