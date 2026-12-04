import { describe, expect, it } from 'vitest';
import stage1Raw from '../../../../src/data/stages/stage1.json';
import { tuning } from '../../../../src/config/tuning.ts';
import {
  distanceRectPoint,
  overlaps1D,
  sweptOverlaps,
} from '../../../../src/sim/collision/collide.ts';
import { GameSim } from '../../../../src/sim/game/GameSim.ts';
import { footprint } from '../../../../src/sim/stage/footprint.ts';
import { parseStageDef } from '../../../../src/sim/stage/stageDef.ts';
import { NO_INPUT } from '../../../../src/sim/types.ts';
import { DT, cloneTuning, eventTypes, makeSim, placeSled, run } from './helpers.ts';

describe('当たり判定の基本', () => {
  it('[REQ-OBS-01] 区間と矩形の重なり', () => {
    expect(overlaps1D(0, 1, 0.5, 2)).toBe(true);
    expect(overlaps1D(0, 1, 1, 2)).toBe(false);
    expect(distanceRectPoint({ x: 0, d: 0, halfW: 1, halfD: 1 }, 4, 5)).toBeCloseTo(5);
  });

  it('[REQ-OBS-01] 90度回転すると幅と奥行が入れ替わる', () => {
    const car = footprint('obs.car', 0);
    const turned = footprint('obs.car', 1);
    expect(turned.halfW).toBeCloseTo(car.halfD);
    expect(turned.halfD).toBeCloseTo(car.halfW);
    // 横向きの車（幅 4.4m）は、正面向き（幅 1.7m）なら当たらない位置でも当たる
    const r0 = { x: 2, d: 10, halfW: car.halfW, halfD: car.halfD };
    const r1 = { x: 2, d: 10, halfW: turned.halfW, halfD: turned.halfD };
    expect(sweptOverlaps(0, 0.4, 9, 10, 0.9, r0)).toBe(false);
    expect(sweptOverlaps(0, 0.4, 9, 10, 0.9, r1)).toBe(true);
  });
});

describe('GameSim の衝突', () => {
  it('[REQ-OBS-01] 正面から当たると衝突し、横にずれていれば当たらない', () => {
    const hit = makeSim([['obstacle', 'obs.trash-station', 0, 30]]);
    run(hit, 1.5);
    expect(hit.entities[0]?.hit).toBe(true);
    expect(hit.score.crashes).toBe(1);

    const miss = makeSim([['obstacle', 'obs.trash-station', 2.5, 30]]);
    run(miss, 1.5);
    expect(miss.entities[0]?.hit).toBe(false);
    expect(miss.entities[0]?.passed).toBe(true);
  });

  it('[REQ-OBS-01] 高さより上にいれば当たらない', () => {
    const t = cloneTuning();
    t.feel.gravity = 0;
    const flying = makeSim([['obstacle', 'obs.traffic-cone', 0, 30]], t);
    flying.airborne = true;
    flying.y = 5;
    run(flying, 1.5);
    expect(flying.entities[0]?.hit).toBe(false);
    expect(flying.score.crashes).toBe(0);
  });

  it('[REQ-OBS-02] 1ステップでカラーコーンを越える速度でもすり抜けない', () => {
    // 120 m/s × 1/60 s = 2m/ステップ。カラーコーン（奥行 0.4m）とソリ（1.8m）の合計 2.2m より大きく進んでも、掃引で当たる
    const t = cloneTuning();
    t.sled.accelTau = 1e9;
    const sim = makeSim([['obstacle', 'obs.traffic-cone', 0, 31.05]], t, 240);
    run(sim, 0.5);
    expect(sim.entities[0]?.hit).toBe(true);
  });

  it('[REQ-OBS-03] 衝突で減速し、イベントを出し、同じ障害物で2回は減速しない', () => {
    const sim = makeSim([['obstacle', 'obs.car', 0, 20]]);
    let crashes = 0;
    for (let i = 0; i < 120; i++) {
      const before = sim.sled.speed;
      sim.step(NO_INPUT, DT);
      for (const e of sim.events) {
        if (e.type === 'crash') {
          crashes += 1;
          expect(e.speedBefore).toBeCloseTo(before, 0);
          expect(e.entityId).toBe(0);
          expect(sim.sled.speed).toBeLessThan(before * 0.6);
        }
      }
      sim.events.length = 0;
    }
    expect(crashes).toBe(1);
    expect(sim.entities[0]?.hit).toBe(true);
    expect(sim.entities[0]?.hitTime).toBeGreaterThan(0);
  });

  it('[REQ-OBS-03] 衝突しても操作は奪わない（横の状態はそのまま）', () => {
    const sim = makeSim([['obstacle', 'obs.car', 0, 20]]);
    placeSled(sim, 0.3);
    run(sim, 1);
    expect(sim.score.crashes).toBe(1);
    run(sim, 0.5, (i) => ({ steer: i === 0 ? 0.2 : 0, flick: 0 }));
    expect(sim.sled.x).toBeGreaterThan(1);
  });

  it('[REQ-OBS-05] コインと燃料を取ると、イベントを出して消える', () => {
    const sim = makeSim([
      ['coin', 'pickup.coin', 0.8, 20],
      ['fuel', 'pickup.fuel', -0.9, 40],
      ['coin', 'pickup.coin', 3, 60],
    ]);
    run(sim, 2);
    expect(sim.entities.map((e) => e.hit)).toEqual([true, true, false]);
    const pickups = sim.events.filter((e) => e.type === 'pickup');
    expect(pickups.map((e) => (e.type === 'pickup' ? e.kind : ''))).toEqual(['coin', 'fuel']);
    expect(sim.score.coins).toBe(1);
    expect(sim.score.fuels).toBe(1);
    expect(sim.boostGauge).toBeCloseTo(tuning.feel.fuelGauge);
  });

  it('[REQ-OBS-06] 遠くの障害物は、ソリが近づくまで判定されない', () => {
    const sim = makeSim([
      ['obstacle', 'obs.car', 2.5, 30],
      ['obstacle', 'obs.car', -2.5, 500],
    ]);
    run(sim, 0.2);
    // 遠くの車の minGap は初期値のまま（調べられていない）
    expect(sim.entities[1]?.minGap).toBe(Infinity);
    run(sim, 2);
    expect(sim.entities[0]?.passed).toBe(true);
    expect(sim.entities[1]?.minGap).toBe(Infinity);
    run(sim, 12);
    expect(sim.entities[1]?.passed).toBe(true);
    expect(eventTypes(sim)).not.toContain('crash');
  });

  it('[NFR-OBS-01] ステージ1の1ステップの平均処理時間が 0.2ms 以下', () => {
    const sim = new GameSim(parseStageDef(stage1Raw), cloneTuning());
    const start = performance.now();
    const steps = 60 * 90;
    for (let i = 0; i < steps; i++) {
      sim.step({ steer: Math.sin(i / 30) * 0.02, flick: 0 }, DT);
      sim.events.length = 0;
    }
    expect((performance.now() - start) / steps).toBeLessThan(0.2);
    expect(sim.sled.distance).toBeGreaterThan(2000);
  });
});
