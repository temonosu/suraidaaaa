import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { eventFeedback } from '../../../../src/render/fx/eventFeedback.ts';
import { computePlace, rivalTargetSpeed } from '../../../../src/sim/rival/rival.ts';
import { NO_INPUT } from '../../../../src/sim/types.ts';
import { cloneTuning, DT, eventTypes, makeSim, run } from '../game/helpers.ts';

describe('敵 NPC（ライバルソリ）', () => {
  it('[REQ-RIVAL-01] 3台の敵 NPC が初期配置され、同じ入力列で位置と順位が決定的に一致する', () => {
    const play = (): string => {
      const sim = makeSim([['obstacle', 'obs.car', -1.9, 60]], cloneTuning());
      expect(sim.rivals.length).toBe(tuning.rival.count);
      // 固有の ID と色を持ち、プレイヤーの前方に並ぶ
      expect(sim.rivals.map((r) => r.id)).toEqual([0, 1, 2]);
      expect(new Set(sim.rivals.map((r) => r.color)).size).toBe(3);
      expect(sim.rivals[0]!.distance).toBeGreaterThan(0);
      expect(sim.rivals[1]!.distance).toBeGreaterThan(sim.rivals[0]!.distance);
      expect(sim.rivals[2]!.distance).toBeGreaterThan(sim.rivals[1]!.distance);

      run(sim, 3, (i) => ({ steer: Math.sin(i / 15) * 0.01, flick: i === 60 ? 1 : 0 }));
      return JSON.stringify([sim.rivals, sim.place()]);
    };
    expect(play()).toBe(play());
  });

  it('[REQ-RIVAL-02] 敵がプレイヤーより後方なら巡航速度より速く追い上げ、前方なら速度を落として競り合う', () => {
    const cruise = 40;
    const base = { paceOffset: 0, wavePhase: 0, stunTimer: 0 };

    const behind = rivalTargetSpeed({ ...base, distance: 70 }, 100, cruise, 0, tuning.rival);
    const even = rivalTargetSpeed({ ...base, distance: 100 }, 100, cruise, 0, tuning.rival);
    const ahead = rivalTargetSpeed({ ...base, distance: 130 }, 100, cruise, 0, tuning.rival);

    expect(behind).toBeGreaterThan(even);
    expect(ahead).toBeLessThan(even);

    // 極端に離れても上下限を超えない
    const farBehind = rivalTargetSpeed({ ...base, distance: 0 }, 500, cruise, 0, tuning.rival);
    const farAhead = rivalTargetSpeed({ ...base, distance: 500 }, 0, cruise, 0, tuning.rival);
    expect(farBehind).toBeLessThanOrEqual(cruise * tuning.rival.maxSpeedFactor);
    expect(farAhead).toBeGreaterThanOrEqual(cruise * tuning.rival.minSpeedFactor);
  });

  it('[REQ-RIVAL-03] 前方に障害物があると安全な横位置へ避け、道幅の端を超えない', () => {
    const t = cloneTuning();
    t.rival.count = 1;
    // 敵 0 の初期位置は x = -1.9, d = 8。その進路上の d = 32 に車を置く
    const sim = makeSim([['obstacle', 'obs.car', -1.9, 32]], t);
    const r = sim.rivals[0]!;
    const startX = r.x;
    const maxEdge = t.sled.roadHalfWidth - t.sled.halfWidth;

    let minDxAtPass = Infinity;
    for (let i = 0; i < 120; i++) {
      sim.step(NO_INPUT, DT);
      expect(Math.abs(r.x)).toBeLessThanOrEqual(maxEdge + 1e-6);
      if (Math.abs(r.distance - 32) < 2.2) {
        minDxAtPass = Math.min(minDxAtPass, Math.abs(r.x - -1.9));
      }
    }
    // 障害物を避けるため横へ移動している（車半幅 0.85 + ソリ半幅 0.4 = 1.25m 以上離れる）
    expect(Math.abs(r.x - startX)).toBeGreaterThan(0.8);
    expect(minDxAtPass).toBeGreaterThan(1.2);
  });

  it('[REQ-RIVAL-04] 通常接触で軽い減速・横弾き・コンボ維持・rivalBump、ブースト接触で敵吹き飛び・rivalSmash', () => {
    // 1. 通常接触
    const t = cloneTuning();
    t.rival.count = 1;
    const sim = makeSim([], t);
    sim.score.combo = 5;
    sim.score.comboTimer = 2;
    const r = sim.rivals[0]!;
    r.x = 0.2;
    r.distance = 2.0;
    r.speed = 20;
    sim.sled.speed = 40;
    const beforeSpeed = sim.sled.speed;
    run(sim, 0.3);
    expect(eventTypes(sim)).toContain('rivalBump');
    expect(sim.sled.speed).toBeLessThan(beforeSpeed);
    expect(sim.sled.speed).toBeGreaterThan(beforeSpeed * t.sled.crashSpeedFactor);
    expect(sim.score.combo).toBe(5); // コンボは維持

    // 2. ブースト中の接触
    const simBoost = makeSim([], t);
    simBoost.boostGauge = 1;
    simBoost.step(NO_INPUT, DT);
    expect(simBoost.boosting).toBe(true);
    const rb = simBoost.rivals[0]!;
    rb.x = 0.1;
    rb.distance = simBoost.sled.distance + 2.5;
    rb.speed = 25;
    const speedBeforeSmash = simBoost.sled.speed;
    run(simBoost, 0.3);
    expect(eventTypes(simBoost)).toContain('rivalSmash');
    expect(simBoost.sled.speed).toBeGreaterThanOrEqual(speedBeforeSmash - 1);
    expect(rb.stunTimer).toBeGreaterThan(0);
    expect(simBoost.score.smashes).toBe(1);

    // 演出対応表も定義されている
    expect(eventFeedback({ type: 'rivalBump', rivalId: 0, side: 1 }).trauma).toBeGreaterThan(0);
    expect(eventFeedback({ type: 'rivalSmash', rivalId: 0, points: 100 }).text).toContain('SMASH!');
  });

  it('[REQ-RIVAL-05] 敵 NPC の直前から横へ避けて追い抜くと nearMiss が発火する', () => {
    const t = cloneTuning();
    t.rival.count = 1;
    const sim = makeSim([], t);
    const r = sim.rivals[0]!;
    // 敵をプレイヤー真正面の 10m 先に低速で配置（0.35s 以内の衝突進路）
    r.x = 0;
    r.distance = 10;
    r.speed = 15;
    r.stunTimer = 1.0; // 低速維持
    sim.sled.speed = 45;

    // 2ステップ衝突進路にいてからフリックで右へ回避して追い抜く
    run(sim, 1.0, (i) => ({ steer: 0, flick: i === 2 ? 1 : 0 }));
    expect(eventTypes(sim)).toContain('nearMiss');
    expect(sim.score.nearMisses).toBeGreaterThanOrEqual(1);
    expect(sim.score.points).toBeGreaterThanOrEqual(t.score.nearMiss);
    expect(sim.boostGauge).toBeGreaterThanOrEqual(t.feel.nearMissGauge);
  });

  it('[REQ-RIVAL-06] 距離差とゴール時刻から順位を計算し、ゴール時に最終順位を確定する', () => {
    const rivals = [
      { distance: 120, finished: false, finishTime: 0 },
      { distance: 80, finished: false, finishTime: 0 },
      { distance: 200, finished: true, finishTime: 10 },
    ];
    // 未ゴール：2人が前（distance 120 とゴール済み）→ 3位
    expect(computePlace(100, false, 0, rivals)).toBe(3);
    // ゴール済み（finishTime = 9）：finishTime < 9 の敵は 0 人 → 1位
    expect(computePlace(200, true, 9, rivals)).toBe(1);
    // ゴール済み（finishTime = 12）：finishTime < 12 の敵は 1 人 → 2位
    expect(computePlace(200, true, 12, rivals)).toBe(2);

    // GameSim でのゴール時確定
    const t = cloneTuning();
    t.rival.count = 2;
    const sim = makeSim([['goal', 'gimmick.goal-gate', 0, 50]], t);
    sim.rivals[0]!.distance = 60;
    sim.rivals[0]!.finished = true;
    sim.rivals[0]!.finishTime = 0.5;
    sim.rivals[1]!.distance = 10;
    run(sim, 2.0);
    expect(sim.finished).toBe(true);
    expect(sim.finishPlace).toBe(2);
    expect(sim.place()).toBe(2);
  });

  it('[REQ-RIVAL-08] プレイヤーと敵 NPC の総数から表示用の順位が 1..総数 に収まる', () => {
    const sim = makeSim([], cloneTuning());
    const total = sim.rivals.length + 1;
    expect(total).toBe(4);
    expect(sim.place()).toBe(4); // スタート時は3台が前方にいるため 4/4
    sim.sled.distance = 100;
    expect(sim.place()).toBe(1); // 全員を抜くと 1/4
  });
});
