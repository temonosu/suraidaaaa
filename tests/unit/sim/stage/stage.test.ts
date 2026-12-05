import { describe, expect, it } from 'vitest';
import stage1Raw from '../../../../src/data/stages/stage1.json';
import testRaw from '../../../../src/data/stages/test.json';
import { tuning } from '../../../../src/config/tuning.ts';
import { createRng } from '../../../../src/sim/random.ts';
import { forkAt, forkSpreadAt, type ForkDef } from '../../../../src/sim/stage/course.ts';
import { footprint } from '../../../../src/sim/stage/footprint.ts';
import {
  freeIntervals,
  generateStage,
  maxCruiseFactor,
} from '../../../../src/sim/stage/generateStage.ts';
import {
  parseStageDef,
  segmentAt,
  StageDefError,
  type StageDef,
} from '../../../../src/sim/stage/stageDef.ts';

const stage1 = parseStageDef(stage1Raw);
const clone = (): Record<string, unknown> =>
  JSON.parse(JSON.stringify(stage1Raw)) as Record<string, unknown>;
const segs = (raw: Record<string, unknown>): Record<string, unknown>[] =>
  raw['segments'] as Record<string, unknown>[];

describe('ステージ定義', () => {
  it('[REQ-STAGE-01] stage1.json とテスト用ステージを読み込める', () => {
    expect(stage1.id).toBe('stage1');
    expect(stage1.length).toBe(4970);
    expect(stage1.segments).toHaveLength(6);
    expect(parseStageDef(testRaw).length).toBe(150);
  });

  it('[REQ-STAGE-01] 必須項目の欠落はエラー', () => {
    const raw = clone();
    delete raw['seed'];
    expect(() => parseStageDef(raw)).toThrow(StageDefError);
  });

  it('[REQ-STAGE-01] 長さ 0 以下はエラー', () => {
    const raw = clone();
    raw['length'] = 0;
    expect(() => parseStageDef(raw)).toThrow(StageDefError);
  });

  it('[REQ-STAGE-01] 区間の重なり・隙間・不足はエラー', () => {
    const overlap = clone();
    (segs(overlap)[1] as Record<string, unknown>)['from'] = 650;
    expect(() => parseStageDef(overlap)).toThrow(/一致/);
    const short = clone();
    segs(short).pop();
    expect(() => parseStageDef(short)).toThrow(/届いていません/);
  });

  it('[REQ-STAGE-01] 障害物でない ID や範囲外の確率はエラー', () => {
    const badId = clone();
    (segs(badId)[0] as Record<string, unknown>)['obstacles'] = { 'env.house': 1 };
    expect(() => parseStageDef(badId)).toThrow(StageDefError);
    const badChance = clone();
    (segs(badChance)[0] as Record<string, unknown>)['coinChance'] = 1.5;
    expect(() => parseStageDef(badChance)).toThrow(StageDefError);
  });

  it('[REQ-STAGE-03] segmentAt は距離が属する区間を返す', () => {
    expect(segmentAt(stage1, 0).cruiseSpeed).toBe(38);
    expect(segmentAt(stage1, 839).cruiseSpeed).toBe(38);
    expect(segmentAt(stage1, 840).cruiseSpeed).toBe(44);
    expect(segmentAt(stage1, 2000).cruiseSpeed).toBe(46);
    expect(segmentAt(stage1, 4000).cruiseSpeed).toBe(52);
    expect(segmentAt(stage1, 9999).cruiseSpeed).toBe(55);
  });
});

describe('疑似乱数', () => {
  it('[REQ-STAGE-02] 同じシードなら同じ列、違うシードなら違う列', () => {
    const a = createRng(42);
    const b = createRng(42);
    const c = createRng(43);
    const sa = Array.from({ length: 10 }, () => a.next());
    expect(Array.from({ length: 10 }, () => b.next())).toEqual(sa);
    expect(Array.from({ length: 10 }, () => c.next())).not.toEqual(sa);
    expect(sa.every((v) => v >= 0 && v < 1)).toBe(true);
  });
});

describe('配置の生成', () => {
  const gen = generateStage(stage1, tuning);
  const roadHalf = tuning.sled.roadHalfWidth;
  const gapHalf = tuning.sled.halfWidth + tuning.stage.gapMargin;

  it('[REQ-STAGE-02] 2回生成すると完全に一致し、シードを変えると変わる', () => {
    const again = generateStage(stage1, tuning);
    expect(again.entities).toEqual(gen.entities);
    const other: StageDef = { ...stage1, seed: stage1.seed + 1 };
    expect(generateStage(other, tuning).entities).not.toEqual(gen.entities);
  });

  it('[REQ-STAGE-02] エンティティは距離順で、id は添字と同じ', () => {
    gen.entities.forEach((e, i) => {
      expect(e.id).toBe(i);
      if (i > 0) expect(e.d).toBeGreaterThanOrEqual((gen.entities[i - 1] as typeof e).d);
    });
  });

  it('[REQ-STAGE-03] 区間ごとに密度と障害物の種類が変わる（後半ほど多い）', () => {
    const obstacles = gen.entities.filter((e) => e.kind === 'obstacle');
    const per100m = (from: number, to: number): number =>
      (obstacles.filter((e) => e.d >= from && e.d < to).length / (to - from)) * 100;
    // 区間（004 design「最初のステージ」）：導入 0–840、中盤 840–1750、クライマックス 3430–4830
    const intro = per100m(120, 840);
    const middle = per100m(840, 1750);
    const climax = per100m(3430, 4830);
    expect(middle).toBeGreaterThan(intro);
    expect(climax).toBeGreaterThan(middle);
    for (const e of obstacles) {
      expect(Object.keys(segmentAt(stage1, e.d).obstacles)).toContain(e.asset);
    }
  });

  it('[REQ-STAGE-04] 全列に、ソリの幅に余裕を加えた幅以上の隙間がある', () => {
    expect(gen.rows.length).toBeGreaterThan(50);
    for (const row of gen.rows) {
      const free = freeIntervals(row.blocked, roadHalf, row.center);
      const widest = Math.max(...free.map(([l, r]) => r - l));
      expect(widest).toBeGreaterThanOrEqual(gapHalf * 2 - 1e-9);
      // 決めた隙間そのものが空いている
      expect(
        free.some(
          ([l, r]) => l <= row.gapCenter - gapHalf + 1e-9 && r >= row.gapCenter + gapHalf - 1e-9,
        ),
      ).toBe(true);
    }
  });

  it('[REQ-STAGE-04] 隣の列の隙間まで、列の間隔と巡航速度から求めた距離で届く', () => {
    // 道ごと（ふつうの道、分岐の左右の道。011 REQ-COURSE-12）に、前の列の距離と隙間を持つ
    const prev = new Map<number, { d: number; gap: number }>([
      [0, { d: tuning.stage.startClear, gap: 0 }],
    ]);
    let fork: ForkDef | undefined;
    for (const row of gen.rows) {
      const k = forkAt(stage1.course, row.d);
      if (row.lane === 0) {
        if (fork) {
          // 合流したあとは、道の中心から始める
          prev.set(0, { d: fork.to, gap: 0 });
          fork = undefined;
        }
      } else if (fork !== k && k) {
        fork = k;
        for (const lane of [-1, 1])
          prev.set(lane, { d: k.from + k.approach, gap: lane * Math.abs(row.center) });
      }
      const p = prev.get(row.lane) as { d: number; gap: number };
      const spacing = row.d - p.d;
      const reach =
        tuning.sled.maxLateralSpeed *
        tuning.stage.reachFactor *
        (spacing /
          (segmentAt(stage1, row.d).cruiseSpeed * maxCruiseFactor(stage1, p.d, row.d, tuning)));
      expect(Math.abs(row.gapCenter - p.gap)).toBeLessThanOrEqual(reach + 1e-9);
      prev.set(row.lane, { d: row.d, gap: row.gapCenter });
    }
  });

  it('[REQ-STAGE-05] スタート直後とゴール手前に障害物がなく、終端にゴールがある', () => {
    const obstacles = gen.entities.filter((e) => e.kind === 'obstacle');
    expect(obstacles.every((e) => e.d > tuning.stage.startClear)).toBe(true);
    expect(obstacles.every((e) => e.d < stage1.length - tuning.stage.goalClear)).toBe(true);
    const last = gen.entities[gen.entities.length - 1];
    expect(last?.kind).toBe('goal');
    expect(last?.d).toBe(stage1.length);
    expect(gen.entities.filter((e) => e.kind === 'goal')).toHaveLength(1);
  });

  it('[REQ-STAGE-06] 取得物とギミックが各種1つ以上あり、隙間の中にある', () => {
    for (const kind of ['coin', 'fuel', 'ramp', 'boostPad'] as const) {
      expect(gen.entities.some((e) => e.kind === kind)).toBe(true);
    }
    // 取得物・ギミックが、同じ距離の障害物と重ならない
    const obstacles = gen.entities.filter((e) => e.kind === 'obstacle');
    for (const e of gen.entities) {
      if (e.kind === 'obstacle' || e.kind === 'goal') continue;
      const fp = footprint(e.asset);
      for (const o of obstacles) {
        const ofp = footprint(o.asset);
        const zOverlap = Math.abs(o.d - e.d) < ofp.halfD + fp.halfD;
        const xOverlap = Math.abs(o.x - e.x) < ofp.halfW + fp.halfW;
        expect(zOverlap && xOverlap).toBe(false);
      }
    }
  });

  it('[REQ-STAGE-07] ゴールゲート以外は、すべて道幅の内側にある', () => {
    for (const e of gen.entities) {
      if (e.kind === 'goal') continue;
      const { halfW } = footprint(e.asset, e.rotY);
      // 道の分岐では、置いた側の道の内側（011 REQ-COURSE-12）
      const c = Math.sign(e.x) * forkSpreadAt(stage1.course, e.d, roadHalf);
      expect(Math.abs(e.x - c) + halfW).toBeLessThanOrEqual(roadHalf + 1e-9);
    }
  });

  it('[NFR-STAGE-01] 生成は 50ms 以内', () => {
    const start = performance.now();
    generateStage(stage1, tuning);
    expect(performance.now() - start).toBeLessThan(50);
  });
});

describe('freeIntervals', () => {
  it('[REQ-STAGE-04] 塞がれていない区間を返す', () => {
    expect(freeIntervals([], 3)).toEqual([[-3, 3]]);
    expect(
      freeIntervals(
        [
          [1, 2],
          [-3, -1],
        ],
        3,
      ),
    ).toEqual([
      [-1, 1],
      [2, 3],
    ]);
  });
});
