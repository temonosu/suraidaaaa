import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { buildBankedGround, buildStripGeometry } from '../../../../src/render/game/CourseGround.ts';
import { fieldRelief, RoadReliefSampler, roadRelief } from '../../../../src/render/snow/relief.ts';
import { CoursePath, type CourseDef } from '../../../../src/sim/stage/course.ts';

const t = tuning.snow;
const HALF = tuning.sled.roadHalfWidth;
const course: CourseDef = { curves: [{ from: 20, to: 80, turn: 30 }], slopes: [] };

describe('雪の起伏', () => {
  it('[REQ-SNOW-09] 道路の雪の起伏は決まった値で、場所によって変わり、大きさの範囲に収まる', () => {
    const limit = t.roadRelief + t.roadReliefTilt * HALF + 1e-9;
    const values: number[] = [];
    for (let s = 0; s < 400; s += 1.3) {
      const v = roadRelief(s, 2, t);
      expect(Math.abs(v)).toBeLessThanOrEqual(limit);
      values.push(v);
    }
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(t.roadRelief * 0.5);
    expect(roadRelief(123.4, 1, t)).toBe(roadRelief(123.4, 1, t));
  });

  it('[REQ-SNOW-09] 道路の雪の起伏は横の位置に対して直線（横2列の帯で形が正確に出る）', () => {
    for (const s of [3, 47.5, 210]) {
      const l = roadRelief(s, -HALF, t);
      const r = roadRelief(s, HALF, t);
      expect(roadRelief(s, 0, t)).toBeCloseTo((l + r) / 2, 9);
      expect(roadRelief(s, HALF / 2, t)).toBeCloseTo(l + (r - l) * 0.75, 9);
    }
  });

  it('[REQ-SNOW-09] 道の外の吹きだまりは 0 以上、最大以下で、道の端の近くでは 0', () => {
    let max = 0;
    for (let s = 0; s < 200; s += 2.1) {
      for (let d = 0; d < 30; d += 0.7) {
        const v = fieldRelief(s, HALF + d, d, t);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(t.fieldRelief + 1e-9);
        if (d <= t.bankCrest) expect(v).toBe(0);
        max = Math.max(max, v);
      }
    }
    expect(max).toBeGreaterThan(t.fieldRelief * 0.4);
  });

  it('[REQ-SNOW-09] 近くの路面用の起伏は、遠くの道路の行の所で同じ値になり、間は直線でつなぐ', () => {
    const r = new RoadReliefSampler(t, 0, 2);
    expect(r.at(10, 1.5)).toBeCloseTo(roadRelief(10, 1.5, t), 9);
    expect(r.at(11, 1.5)).toBeCloseTo((roadRelief(10, 1.5, t) + roadRelief(12, 1.5, t)) / 2, 9);
  });

  it('[REQ-SNOW-09] 遠くの道路の帯と、地面の道の端の頂点に、同じ道路の起伏が乗る', () => {
    const path = new CoursePath(course, 0, 100, 1);
    const road = buildStripGeometry(path, 0, 100, 2, HALF, 0, (s, x) => roadRelief(s, x, t));
    const flat = buildStripGeometry(path, 0, 100, 2, HALF, 0);
    const rp = road.getAttribute('position');
    const fp = flat.getAttribute('position');
    const rt = road.getAttribute('track');
    for (let i = 0; i < rp.count; i++) {
      expect(rp.getY(i) - fp.getY(i)).toBeCloseTo(roadRelief(rt.getY(i), rt.getX(i), t), 5);
    }
    const g = buildBankedGround(path, 0, 100, 2, HALF, 80, t);
    const gp = g.getAttribute('position');
    const gt = g.getAttribute('track');
    let edges = 0;
    for (let i = 0; i < gp.count; i++) {
      if (Math.abs(Math.abs(gt.getX(i)) - HALF) > 1e-6) continue;
      edges++;
      // 地面の頂点は平らな道路（y=0 の帯）からの高さ
      const p = { x: 0, y: 0, z: 0 };
      path.toWorld(gt.getY(i), gt.getX(i), 0, p);
      expect(gp.getY(i) - p.y).toBeCloseTo(roadRelief(gt.getY(i), gt.getX(i), t), 5);
    }
    expect(edges).toBe(51 * 2);
  });
});
