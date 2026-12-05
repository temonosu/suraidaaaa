import { describe, expect, it } from 'vitest';
import stage1Raw from '../../../../src/data/stages/stage1.json';
import { tuning } from '../../../../src/config/tuning.ts';
import {
  CourseDefError,
  CoursePath,
  cruiseFactor,
  gradeAt,
  headingAt,
  heightAt,
  parseCourse,
  type CourseDef,
} from '../../../../src/sim/stage/course.ts';
import { generateStage } from '../../../../src/sim/stage/generateStage.ts';
import { parseStageDef } from '../../../../src/sim/stage/stageDef.ts';

const L = tuning.course;
const COURSE: CourseDef = {
  curves: [{ from: 100, to: 300, turn: 30 }],
  slopes: [
    { from: 150, to: 350, rise: -12 },
    { from: 500, to: 650, rise: 8 },
  ],
};

describe('コース形状の定義', () => {
  it('[REQ-COURSE-01] course を読み、省略時は平らな直線', () => {
    const c = parseCourse({ curves: [{ from: 0, to: 200, turn: -20 }] }, 1000, L);
    expect(c.curves).toEqual([{ from: 0, to: 200, turn: -20 }]);
    expect(c.slopes).toEqual([]);
    const flat = parseCourse(undefined, 1000, L);
    expect(headingAt(flat, 500)).toBe(0);
    expect(heightAt(flat, 500)).toBe(0);
    expect(gradeAt(flat, 500)).toBe(0);
  });

  it('[REQ-COURSE-01] 重なり・範囲外・急すぎる坂とカーブはエラー', () => {
    const bad = [
      {
        curves: [
          { from: 0, to: 300, turn: 10 },
          { from: 200, to: 400, turn: 10 },
        ],
      },
      { slopes: [{ from: 900, to: 1100, rise: -5 }] },
      { slopes: [{ from: 0, to: 100, rise: -12 }] }, // 最大勾配 18%
      { curves: [{ from: 0, to: 100, turn: 60 }] }, // 半径 約 64m
      { curves: [{ from: 0, to: 100 }] },
      { slopes: 'x' },
    ];
    for (const raw of bad) expect(() => parseCourse(raw, 1000, L)).toThrow(CourseDefError);
  });

  it('[REQ-COURSE-01] ステージ定義から course を読む', () => {
    const def = parseStageDef(stage1Raw);
    expect(def.course.curves.length).toBeGreaterThan(0);
    const raw = JSON.parse(JSON.stringify(stage1Raw)) as Record<string, unknown>;
    raw['course'] = { slopes: [{ from: 10, to: 20, rise: 5 }] };
    expect(() => parseStageDef(raw)).toThrow(CourseDefError);
  });

  it('[REQ-COURSE-02] 向き・高さ・勾配が区間の境目で連続し、区間の外では一定', () => {
    for (const s of [100, 150, 300, 350, 500, 650]) {
      const e = 1e-3;
      expect(headingAt(COURSE, s + e)).toBeCloseTo(headingAt(COURSE, s - e), 3);
      expect(heightAt(COURSE, s + e)).toBeCloseTo(heightAt(COURSE, s - e), 3);
      expect(gradeAt(COURSE, s + e)).toBeCloseTo(gradeAt(COURSE, s - e), 3);
    }
    expect(headingAt(COURSE, 1000)).toBeCloseTo((30 * Math.PI) / 180);
    expect(heightAt(COURSE, 1000)).toBeCloseTo(-4);
    // 勾配は高さの傾き
    const s = 240;
    expect(gradeAt(COURSE, s)).toBeCloseTo(
      (heightAt(COURSE, s + 0.01) - heightAt(COURSE, s - 0.01)) / 0.02,
      3,
    );
  });

  it('[REQ-COURSE-03] 下りで巡航速度の倍率が上がり、上りで下がる（範囲内）', () => {
    expect(cruiseFactor(0, L)).toBe(1);
    expect(cruiseFactor(-0.1, L)).toBeCloseTo(1.25);
    expect(cruiseFactor(0.1, L)).toBeCloseTo(0.75);
    expect(cruiseFactor(-1, L)).toBe(L.maxCruiseFactor);
  });
});

describe('CoursePath', () => {
  const path = new CoursePath(COURSE, -100, 1000, 1);

  it('[REQ-COURSE-05] 直線部分では、距離 s が z = −s に対応する', () => {
    const p = path.toWorld(50, 1.5, 0.3);
    expect(p.x).toBeCloseTo(1.5);
    expect(p.y).toBeCloseTo(0.3);
    expect(p.z).toBeCloseTo(-50);
    expect(path.toWorld(-50, 0, 0).z).toBeCloseTo(50);
  });

  it('[REQ-COURSE-05] 横方向は中心線に垂直で、距離は横位置と等しい。高さは坂に沿う', () => {
    for (const s of [120, 200, 280, 600]) {
      const c = path.sample(s);
      const a = path.toWorld(s, 0, 0);
      const b = path.toWorld(s, 3, 0);
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeCloseTo(3);
      const fwd = [Math.sin(c.heading), -Math.cos(c.heading)] as const;
      expect((b.x - a.x) * fwd[0] + (b.z - a.z) * fwd[1]).toBeCloseTo(0);
      expect(a.y).toBeCloseTo(heightAt(COURSE, s));
    }
  });

  it('[REQ-COURSE-05] 中心線に沿った長さは距離 s と一致する（右へ曲がる）', () => {
    let len = 0;
    let prev = path.toWorld(0, 0, 0);
    for (let s = 1; s <= 400; s++) {
      const p = path.toWorld(s, 0, 0);
      len += Math.hypot(p.x - prev.x, p.z - prev.z);
      prev = { ...p };
    }
    expect(len).toBeCloseTo(400, 0);
    expect(path.toWorld(400, 0, 0).x).toBeGreaterThan(20); // 右へ曲がった
  });

  it('[NFR-COURSE-01] sample は 1 回 2µs 以下', () => {
    const p = new CoursePath(parseStageDef(stage1Raw).course, -100, 3150, 1);
    const start = performance.now();
    let acc = 0;
    for (let i = 0; i < 100_000; i++) acc += p.toWorld((i * 0.031) % 3000, 1, 0).x;
    expect((performance.now() - start) / 100_000).toBeLessThan(0.002);
    expect(Number.isFinite(acc)).toBe(true);
  });
});

describe('ステージ1の起伏', () => {
  it('[REQ-COURSE-08] カーブと、上り・下りの坂が複数ある', () => {
    const { course } = parseStageDef(stage1Raw);
    expect(course.curves.length).toBeGreaterThanOrEqual(4);
    expect(course.curves.some((c) => c.turn > 0) && course.curves.some((c) => c.turn < 0)).toBe(
      true,
    );
    expect(course.slopes.filter((s) => s.rise < 0).length).toBeGreaterThanOrEqual(2);
    expect(course.slopes.filter((s) => s.rise > 0).length).toBeGreaterThanOrEqual(1);
    // 大きな坂（高さ 14m 以上。ADR 0009 で 0.7 倍に縮めた）と、短いうねり（上ってすぐ下る、長さ 80m 以下の坂の組）がある
    expect(course.slopes.filter((s) => Math.abs(s.rise) >= 14).length).toBeGreaterThanOrEqual(3);
    const rolls = course.slopes.filter((s, i) => {
      const next = course.slopes[i + 1];
      return s.rise > 0 && s.to - s.from <= 80 && next?.from === s.to && next.rise < 0;
    });
    expect(rolls.length).toBeGreaterThanOrEqual(4);
  });

  it('[REQ-COURSE-04] カーブの有無で、配置の生成結果は変わらない', () => {
    const def = parseStageDef(stage1Raw);
    const straight = { ...def, course: { ...def.course, curves: [] } };
    expect(generateStage(straight, tuning).entities).toEqual(generateStage(def, tuning).entities);
  });
});
