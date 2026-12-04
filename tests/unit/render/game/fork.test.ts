import type { BufferGeometry } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { FollowCamera } from '../../../../src/render/camera/FollowCamera.ts';
import { buildMedian, CourseGround, medianTop } from '../../../../src/render/game/CourseGround.ts';
import { createModelFactory } from '../../../../src/render/models/ModelFactory.ts';
import { CoursePath, forkSpreadAt, type CourseDef } from '../../../../src/sim/stage/course.ts';

const half = tuning.sled.roadHalfWidth;
/** 200〜700m で、分離帯 12m の2本に分かれる */
const FORKED: CourseDef = {
  curves: [],
  slopes: [],
  forks: [{ from: 200, to: 700, median: 12, approach: 120 }],
};
const path = new CoursePath(FORKED, -50, 1000, 2);
const spread = (s: number) => forkSpreadAt(FORKED, s, half);

/** 距離 s の行の頂点の横位置（track.x）の一覧 */
function lateralsAt(g: BufferGeometry, s: number): number[] {
  const track = g.getAttribute('track');
  const out: number[] = [];
  for (let v = 0; v < track.count; v++)
    if (Math.abs(track.getY(v) - s) < 1e-6) out.push(track.getX(v));
  return out.sort((a, b) => a - b);
}

describe('道の分岐と合流（描画）', () => {
  it('[REQ-COURSE-12] 道路は分岐で広がり、道の外の地面はその外から始まる', () => {
    const factory = createModelFactory({ manifest: {}, loadGltf: vi.fn(), warn: vi.fn() });
    const ground = new CourseGround(factory, path, {
      roadHalfWidth: half,
      groundHalfWidth: 80,
      step: 2,
      bank: tuning.snow,
    });
    const [groundMesh, road] = ground.objects as unknown as { geometry: BufferGeometry }[];
    for (const s of [100, 260, 450, 800]) {
      const w = half + spread(s);
      expect(lateralsAt(road!.geometry, s)).toEqual([-w, w].map((v) => expect.closeTo(v, 5)));
      // 地面のいちばん内側の列は、道路の端
      const g = lateralsAt(groundMesh!.geometry, s);
      expect(Math.min(...g.filter((x) => x > 0))).toBeCloseTo(w, 5);
    }
    // 分離帯の上面と縁石が加わる
    expect(ground.objects.length).toBeGreaterThanOrEqual(4);
    ground.dispose();
  });

  it('[REQ-COURSE-12] 分離帯は、広がりが道幅を超えた所だけ、道の真ん中に作る', () => {
    const { top, curb } = buildMedian(path, FORKED, half, 2);
    expect(curb.getAttribute('position').count).toBeGreaterThan(0);
    const track = top.getAttribute('track');
    const pos = top.getAttribute('position');
    for (let v = 0; v < track.count; v++) {
      const s = track.getY(v);
      const m = Math.max(spread(s) - half, 0);
      expect(Math.abs(track.getX(v))).toBeLessThanOrEqual(m + 1e-6);
      // 上面は縁石の高さ以上（道路の起伏なし。直線で平らなので y は道路からの高さ）
      expect(pos.getY(v)).toBeGreaterThanOrEqual(medianTop(m, m) - 1e-6);
    }
    expect(lateralsAt(top, 450).length).toBeGreaterThan(0);
    expect(lateralsAt(top, 150).length).toBe(0);
  });

  it('[REQ-COURSE-12] カメラは道の広がりで動いた分を除いて追い、分離帯の上に寄らない', () => {
    const cam = new FollowCamera(tuning);
    cam.setPath(path);
    const x = spread(450);
    // ドリーズーム（003 REQ-CAM-03）で引かない速さにして、横の追従だけを見る
    const target = { x, y: 0, z: -450, vx: 0, speed: tuning.camera.dollySpeedLow, shift: x };
    cam.reset(target);
    cam.update(target, 1 / 60);
    // 直線のコースでは、ワールドの x が横位置
    expect(cam.camera.position.x).toBeCloseTo(x, 3);
    const plain = new FollowCamera(tuning);
    plain.setPath(path);
    const noShift = { ...target, shift: 0 };
    plain.reset(noShift);
    plain.update(noShift, 1 / 60);
    expect(plain.camera.position.x).toBeCloseTo(x * tuning.camera.followRatio, 3);
  });
});
