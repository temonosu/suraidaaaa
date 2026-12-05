import { describe, expect, it } from 'vitest';
import stage1Raw from '../../../../src/data/stages/stage1.json';
import { tuning } from '../../../../src/config/tuning.ts';
import { GameSim } from '../../../../src/sim/game/GameSim.ts';
import { forkBounds, lateralLimit } from '../../../../src/sim/sled/sledPhysics.ts';
import {
  CourseDefError,
  forkAt,
  forkSpreadAt,
  forkSpreadMax,
  parseCourse,
  type CourseDef,
} from '../../../../src/sim/stage/course.ts';
import { freeIntervals, generateStage } from '../../../../src/sim/stage/generateStage.ts';
import { footprint } from '../../../../src/sim/stage/footprint.ts';
import { parseStageDef, type StageDef } from '../../../../src/sim/stage/stageDef.ts';
import { NO_INPUT, type InputFrame } from '../../../../src/sim/types.ts';
import { DT, FLAT_STAGE, cloneTuning } from './helpers.ts';

const half = tuning.sled.roadHalfWidth;
const hw = tuning.sled.halfWidth;
const L = { ...tuning.course, laneHalf: half };
/** 200〜700m で、分離帯 12m の2本に分かれる（前後 120m で広げる・寄せる） */
const FORKED: CourseDef = {
  curves: [],
  slopes: [],
  forks: [{ from: 200, to: 700, median: 12, approach: 120 }],
};
const K = FORKED.forks![0]!;
const steer = (v: number): InputFrame => ({ steer: v, flick: 0 });

function simAt(x: number): GameSim {
  const stage: StageDef = { ...FLAT_STAGE, course: FORKED };
  const t = cloneTuning();
  t.rival.count = 0;
  const sim = new GameSim(stage, t, []);
  sim.sled.distance = 150;
  sim.sled.x = x;
  sim.sled.targetX = x;
  return sim;
}

function runTo(sim: GameSim, s: number, input: () => InputFrame = () => NO_INPUT): string[] {
  const types: string[] = [];
  while (sim.sled.distance < s) {
    sim.step(input(), DT);
    for (const e of sim.events) types.push(e.type);
    sim.events.length = 0;
    // どの時点でも、いる側の道の範囲の中にいる
    expect(sim.sled.x).toBeGreaterThanOrEqual(sim.bounds.lo - 1e-9);
    expect(sim.sled.x).toBeLessThanOrEqual(sim.bounds.hi + 1e-9);
  }
  return types;
}

describe('道の分岐と合流（コース）', () => {
  it('[REQ-COURSE-12] forks を読み、不正な指定はエラー', () => {
    const ok = parseCourse({ forks: [{ from: 100, to: 600, median: 10, approach: 120 }] }, 1000, L);
    expect(ok.forks).toEqual([{ from: 100, to: 600, median: 10, approach: 120 }]);
    expect(parseCourse({ forks: [] }, 1000, L).forks).toBeUndefined();
    const bad: unknown[] = [
      { forks: [{ from: 600, to: 1100, median: 10, approach: 120 }] }, // 範囲外
      { forks: [{ from: 100, to: 300, median: 10, approach: 120 }] }, // approach が長すぎる
      { forks: [{ from: 100, to: 600, median: 0, approach: 120 }] }, // 分離帯なし
      { forks: [{ from: 100, to: 600, median: 30, approach: 120 }] }, // 広がり方が急すぎる
      {
        forks: [
          { from: 100, to: 400, median: 10, approach: 120 },
          { from: 350, to: 700, median: 10, approach: 120 },
        ],
      }, // 重なり
      {
        lifts: [{ from: 200, to: 400, height: 5, approach: 60 }],
        forks: [{ from: 100, to: 600, median: 10, approach: 120 }],
      }, // 陸橋と重なる
    ];
    for (const raw of bad) expect(() => parseCourse(raw, 1000, L)).toThrow(CourseDefError);
  });

  it('[REQ-COURSE-12] 道の広がりは分岐の外で 0、分かれきった所で最大、なめらかに変わる', () => {
    const max = forkSpreadMax(K, half);
    expect(max).toBe(half + 6);
    expect(forkSpreadAt(FORKED, 199, half)).toBe(0);
    expect(forkSpreadAt(FORKED, 450, half)).toBeCloseTo(max, 9);
    expect(forkSpreadAt(FORKED, 701, half)).toBe(0);
    let prev = 0;
    for (let s = 200; s <= 700; s += 1) {
      const v = forkSpreadAt(FORKED, s, half);
      expect(Math.abs(v - prev)).toBeLessThan(tuning.course.maxForkDrift + 1e-9);
      prev = v;
    }
    expect(forkAt(FORKED, 450)).toBe(K);
    expect(forkAt(FORKED, 100)).toBeUndefined();
  });

  it('[REQ-COURSE-12] ステージ1に分岐が1つ以上ある', () => {
    expect(parseStageDef(stage1Raw).course.forks?.length ?? 0).toBeGreaterThan(0);
  });
});

describe('道の分岐と合流（ソリ）', () => {
  it('[REQ-COURSE-12][REQ-SLED-07] 分離帯があれば、いる側の道の内側だけに制限する', () => {
    const max = forkSpreadMax(K, half);
    expect(forkBounds(tuning.sled, 0, 1)).toEqual({
      lo: -lateralLimit(tuning.sled),
      hi: lateralLimit(tuning.sled),
    });
    // 分離帯がまだない（広がり < 道幅の半分 − ソリの半幅）ときは、広い1本の道
    const wide = forkBounds(tuning.sled, 2, 1);
    expect(wide.lo).toBeCloseTo(-(half + 2 - hw), 9);
    expect(wide.hi).toBeCloseTo(half + 2 - hw, 9);
    const right = forkBounds(tuning.sled, max, 1);
    expect(right.lo).toBeCloseTo(max - half + hw, 9);
    expect(right.hi).toBeCloseTo(max + half - hw, 9);
    const left = forkBounds(tuning.sled, max, -1);
    expect(left).toEqual({ lo: -right.hi, hi: -right.lo });
  });

  it('[REQ-COURSE-12] ソリは道と一緒に動き、近い側の道を走って、合流したら元の道に戻る', () => {
    const max = forkSpreadMax(K, half);
    for (const x of [0.5, -1.2]) {
      const sim = simAt(x);
      runTo(sim, 450);
      // 道の中心からの位置を保ったまま、近い側の道へ
      expect(sim.sled.x).toBeCloseTo(Math.sign(x) * max + x, 6);
      runTo(sim, 760);
      expect(sim.sled.x).toBeCloseTo(x, 6);
    }
  });

  it('[REQ-COURSE-12] 真ん中にいたソリは、分離帯の先端で近い側の道へ押し出される', () => {
    const sim = simAt(0);
    runTo(sim, 450);
    expect(sim.sled.x).toBeGreaterThan(0);
    // 分離帯へ向かって操作し続けても、分離帯には入らない。こすれる（scrape）
    const types = runTo(sim, 560, () => steer(-0.05));
    expect(sim.sled.x).toBeCloseTo(sim.bounds.lo, 9);
    expect(sim.bounds.lo).toBeGreaterThan(0);
    expect(types).toContain('scrape');
    // 反対へ操作すれば、すぐに離れる（超過分を溜めない）
    const before = sim.sled.x;
    runTo(sim, 562, () => steer(0.05));
    expect(sim.sled.x).toBeGreaterThan(before);
  });

  it('[REQ-COURSE-12] 同じ入力からは同じ結果になる', () => {
    const a = simAt(0.2);
    const b = simAt(0.2);
    const input = () => steer(0.01);
    runTo(a, 760, input);
    runTo(b, 760, input);
    expect(a.sled).toEqual(b.sled);
  });
});

describe('道の分岐と合流（配置）', () => {
  const stage1 = parseStageDef(stage1Raw);
  const gen = generateStage(stage1, tuning);
  const forks = stage1.course.forks ?? [];

  it('[REQ-COURSE-12][REQ-STAGE-04] 分かれた道それぞれに列を置き、隙間を残す。広げる・寄せる所には置かない', () => {
    const gapHalf = tuning.sled.halfWidth + tuning.stage.gapMargin;
    for (const k of forks) {
      const rows = gen.rows.filter((r) => r.d > k.from && r.d < k.to);
      expect(rows.length).toBeGreaterThan(4);
      for (const r of rows) {
        expect(r.lane).not.toBe(0);
        expect(r.d).toBeGreaterThan(k.from + k.approach);
        expect(r.d).toBeLessThan(k.to - k.approach);
        expect(r.center).toBeCloseTo(r.lane * forkSpreadMax(k, half), 9);
        const free = freeIntervals(r.blocked, half, r.center);
        expect(
          free.some(
            ([l, h]) => l <= r.gapCenter - gapHalf + 1e-9 && h >= r.gapCenter + gapHalf - 1e-9,
          ),
        ).toBe(true);
      }
      expect(rows.some((r) => r.lane < 0)).toBe(true);
      expect(rows.some((r) => r.lane > 0)).toBe(true);
      // 障害物は、置いた道の幅の内側
      const obstacles = gen.entities.filter(
        (e) => e.kind === 'obstacle' && e.d > k.from && e.d < k.to,
      );
      for (const e of obstacles) {
        const c = Math.sign(e.x) * forkSpreadMax(k, half);
        const { halfW } = footprint(e.asset, e.rotY);
        expect(Math.abs(e.x - c) + halfW).toBeLessThanOrEqual(half + 1e-9);
        expect(e.d).toBeGreaterThan(k.from + k.approach);
      }
    }
  });

  it('[REQ-COURSE-12] 左右の道で並びが違う', () => {
    for (const k of forks) {
      const lane = (side: number) =>
        gen.entities
          .filter(
            (e) => e.kind === 'obstacle' && e.d > k.from && e.d < k.to && Math.sign(e.x) === side,
          )
          .map((e) => Math.round(e.d));
      expect(lane(-1)).not.toEqual(lane(1));
    }
  });
});
