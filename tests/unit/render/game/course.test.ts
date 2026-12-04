import { describe, expect, it, vi } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { FollowCamera } from '../../../../src/render/camera/FollowCamera.ts';
import { buildStripGeometry, CourseGround } from '../../../../src/render/game/CourseGround.ts';
import { splitLongPlacements } from '../../../../src/render/game/Scenery.ts';
import {
  buildTileLayout,
  isTurned,
  placementHalfX,
} from '../../../../src/render/game/sceneryLayout.ts';
import { sledPitch } from '../../../../src/render/game/sledPose.ts';
import { createModelFactory } from '../../../../src/render/models/ModelFactory.ts';
import { CoursePath, type CourseDef } from '../../../../src/sim/stage/course.ts';

const COURSE: CourseDef = {
  curves: [{ from: 50, to: 250, turn: 35 }],
  slopes: [{ from: 100, to: 300, rise: -15 }],
};
const path = new CoursePath(COURSE, -100, 600, 1);

describe('コースに沿った描画', () => {
  it('[REQ-COURSE-05] 長さ可変の背景は上限以下に分け、合計の長さと範囲は変えない', () => {
    const layout = buildTileLayout(60, 7);
    const split = splitLongPlacements(layout, tuning.course.scenerySplit);
    for (const id of ['env.block-wall', 'env.hedge', 'env.wires'] as const) {
      const total = (ps: typeof layout) =>
        ps.filter((p) => p.id === id).reduce((sum, p) => sum + (p.length ?? 0), 0);
      expect(total(split)).toBeCloseTo(total(layout));
      expect(split.filter((p) => p.id === id).every((p) => (p.length ?? 0) <= 10 + 1e-9)).toBe(
        true,
      );
    }
    // 分けた部品は、元の範囲の中に収まる
    const wall = layout.find((p) => p.id === 'env.block-wall');
    const pieces = split.filter((p) => p.id === 'env.block-wall' && p.x === wall?.x);
    const ends = pieces.flatMap((p) => [p.z - (p.length ?? 0) / 2, p.z + (p.length ?? 0) / 2]);
    expect(Math.max(...ends)).toBeLessThanOrEqual(0 + 1e-9);
  });

  it('[REQ-STAGE-08] [REQ-COURSE-05] glTF の塀は部品の長さに近い区間に分け、模様を引き伸ばさない', () => {
    const layout = buildTileLayout(60, 7);
    const unit = 4;
    const split = splitLongPlacements(layout, tuning.course.scenerySplit, (id) =>
      id === 'env.block-wall' ? unit : 1,
    );
    const walls = split.filter((p) => p.id === 'env.block-wall');
    const total = (ps: typeof layout) =>
      ps.filter((p) => p.id === 'env.block-wall').reduce((s, p) => s + (p.length ?? 0), 0);
    expect(total(split)).toBeCloseTo(total(layout));
    for (const p of walls) {
      // 区間の数を丸めるので、部品の長さの ±半分の範囲に収まる
      expect(p.length ?? 0).toBeGreaterThan(unit * 0.66);
      expect(p.length ?? 0).toBeLessThan(unit * 1.5);
    }
    // 部品の長さが 1 のもの（生け垣の仮アセット）は、これまでどおり上限で分ける
    const hedges = split.filter((p) => p.id === 'env.hedge');
    expect(hedges.length).toBe(
      splitLongPlacements(layout, tuning.course.scenerySplit).filter((p) => p.id === 'env.hedge')
        .length,
    );
  });

  it('[REQ-COURSE-05] 最も急なカーブでも、分けた背景の部品のふくらみは道の外側に収まる', () => {
    // 弦の長さ L、半径 R のふくらみ（サジッタ）は L²/(8R)
    const sagitta = tuning.course.scenerySplit ** 2 / (8 * tuning.course.minRadius);
    const half = tuning.sled.roadHalfWidth;
    for (const p of buildTileLayout(60, half * 2)) {
      // 90 度回した部品（横道沿い）は横に分けるので、道に沿ったふくらみは出ない
      if (p.length === undefined || isTurned(p)) continue;
      const halfW = placementHalfX(p);
      expect(Math.abs(p.x) - halfW - sagitta).toBeGreaterThan(half);
    }
  });

  it('[REQ-COURSE-05][NFR-COURSE-01] 道路と地面は中心線に沿ったメッシュ1つずつ', () => {
    const g = buildStripGeometry(path, 0, 300, 2, 3.5, 0);
    const pos = g.getAttribute('position');
    expect(pos.count).toBe(151 * 2);
    // 坂を下った先の頂点は低い
    expect(pos.getY(pos.count - 1)).toBeCloseTo(-15, 1);
    // 法線は上向き
    expect(g.getAttribute('normal').getY(0)).toBeGreaterThan(0.9);
    const factory = createModelFactory({ manifest: {}, loadGltf: vi.fn(), warn: vi.fn() });
    const ground = new CourseGround(factory, path, {
      roadHalfWidth: 3.5,
      groundHalfWidth: 80,
      step: 2,
    });
    expect(ground.objects).toHaveLength(2);
  });

  it('[REQ-COURSE-06] カメラはコースに沿ってソリの後方にあり、カーブの先を向く', () => {
    const cam = new FollowCamera(tuning);
    cam.setPath(path);
    cam.setAspect(9 / 19.5);
    const s = 150; // カーブの途中
    // ドリーズーム（003 REQ-CAM-03）で引かない速さにして、後方の距離を offsetZ で比べる
    const target = { x: 0, y: 0, z: -s, vx: 0, speed: tuning.camera.dollySpeedLow };
    cam.reset(target);
    for (let i = 0; i < 120; i++) cam.update(target, 1 / 60);
    const sled = path.toWorld(s, 0, 0);
    const behind = path.toWorld(s - tuning.camera.offsetZ, 0, 0);
    const p = cam.camera.position;
    expect(Math.hypot(p.x - behind.x, p.z - behind.z)).toBeLessThan(0.5);
    expect(p.y).toBeGreaterThan(sled.y + 1);
    // 視線の向きは、道の先（ソリより少し右＝曲がる方向）を向く
    const dir = cam.camera.getWorldDirection(cam.camera.position.clone());
    const h = path.sample(s).heading;
    const straight = { x: Math.sin(h), z: -Math.cos(h) };
    expect(dir.x * straight.x + dir.z * straight.z).toBeGreaterThan(0.9);
    expect(dir.x).toBeGreaterThan(Math.sin(path.sample(s - tuning.camera.offsetZ).heading) - 0.05);
  });

  it('[REQ-COURSE-07] 下り坂で前に傾き、上り坂で後ろに傾く', () => {
    expect(sledPitch(-0.1)).toBeLessThan(0);
    expect(sledPitch(0.1)).toBeGreaterThan(0);
    expect(sledPitch(0)).toBe(0);
    expect(path.sample(200).grade).toBeLessThan(0);
  });
});
