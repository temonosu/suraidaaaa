import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import { canClearBeforeHit, slowTimeScale } from '../../../../src/sim/game/GameSim.ts';
import { comboMultiplier } from '../../../../src/sim/scoring/scoring.ts';
import { NO_INPUT } from '../../../../src/sim/types.ts';
import { DT, cloneTuning, eventTypes, makeSim, run } from './helpers.ts';

// ゴミ集積所：幅 1.2m。ソリの半幅 0.4 + 障害物の半幅 0.6 = 1.0m が接触の境目
const TRASH = 'obs.trash-station' as const;

describe('ニアミス', () => {
  it('[REQ-FEEL-01] ぶつかる手前（回避判定時間以内）で避け切れる十分な横入力が入ると、通過を待たずその瞬間にニアミスになる', () => {
    // 障害物は d=30, x=0（前端 29.5m）。0.35s 以内（i=27, distance≈18m）でフリック回避した瞬間に手前で発火
    const sim = makeSim([['obstacle', TRASH, 0, 30]]);
    let triggeredAtDistance = Infinity;
    for (let i = 0; i < 90; i++) {
      sim.step({ steer: 0, flick: i === 27 ? 1 : 0 }, DT);
      if (triggeredAtDistance === Infinity && sim.events.some((e) => e.type === 'nearMiss')) {
        triggeredAtDistance = sim.sled.distance;
      }
    }
    expect(sim.score.crashes).toBe(0);
    expect(triggeredAtDistance).toBeLessThan(28); // 障害物（d=30）を通過する前の手前で発火
    expect(sim.score.nearMisses).toBe(1);
    expect(sim.score.points).toBe(tuning.score.nearMiss);
    expect(sim.boostGauge).toBeCloseTo(tuning.feel.nearMissGauge);

    // 遅すぎて避け切れない入力（frontGap=1.5m で通常ステア）は canClearBeforeHit が false
    expect(
      canClearBeforeHit(
        { x: 0, vx: 0, targetX: 2.0, dashTime: 0, dashDir: 0 },
        0,
        1.0,
        1.5,
        40,
        tuning.sled,
      ),
    ).toBe(false);
    // 十分な残り距離でのフリック入力は true
    expect(
      canClearBeforeHit(
        { x: 0, vx: 0, targetX: 2.6, dashTime: 0.25, dashDir: 1 },
        0,
        1.0,
        10,
        40,
        tuning.sled,
      ),
    ).toBe(true);
  });

  it('[REQ-FEEL-01] ニアミスのあと同じ障害物に戻ってぶつかると、そのニアミスの得点・回数・ゲージが取り消される', () => {
    // 右へフリックして手前でニアミスが出たあと、左へ切り返して同じ障害物（d=30, x=0）にぶつかる
    const sim = makeSim([['obstacle', TRASH, 0, 30]]);
    let nearMissSeen = false;
    for (let i = 0; i < 90; i++) {
      sim.step({ steer: 0, flick: i === 27 ? 1 : i === 33 ? -1 : 0 }, DT);
      if (sim.events.some((e) => e.type === 'nearMiss')) nearMissSeen = true;
    }
    expect(nearMissSeen).toBe(true);
    expect(sim.score.crashes).toBe(1);
    expect(sim.score.nearMisses).toBe(0);
    expect(sim.score.points).toBe(0);
    expect(sim.boostGauge).toBeCloseTo(0);
  });

  it('[REQ-FEEL-01] 最初から横をスレスレで通過・早すぎる回避・衝突・空中ではニアミスにならない', () => {
    // 最初から横をスレスレ（隙間 0.3m）で直進しても、衝突進路にいなければニアミスにならない
    const straightClose = makeSim([['obstacle', TRASH, 1.3, 30]]);
    run(straightClose, 1.5);
    expect(straightClose.score.crashes).toBe(0);
    expect(straightClose.score.nearMisses).toBe(0);

    // 十分手前（d=60 に対して開始直後、約 1.4s 前）に避け終えていた場合はニアミスにならない
    const earlyDodge = makeSim([['obstacle', TRASH, 0, 60]]);
    run(earlyDodge, 2.0, (i) => ({ steer: 0, flick: i === 1 ? 1 : 0 }));
    expect(earlyDodge.score.crashes).toBe(0);
    expect(earlyDodge.score.nearMisses).toBe(0);

    // 衝突はニアミスにならない
    const crash = makeSim([['obstacle', TRASH, 0.9, 30]]);
    run(crash, 1.5);
    expect(crash.score.crashes).toBe(1);
    expect(crash.score.nearMisses).toBe(0);

    // 空中で避けて通過してもニアミスにならない
    const t = cloneTuning();
    t.feel.gravity = 0;
    const air = makeSim([['obstacle', TRASH, 0, 30]], t);
    air.airborne = true;
    air.y = 3;
    run(air, 1.5, (i) => ({ steer: 0, flick: i === 27 ? 1 : 0 }));
    expect(air.score.nearMisses).toBe(0);
  });

  it('[REQ-FEEL-02] ニアミスで滑らかにスローになり、滑らかに元に戻る。クールダウン中は再発しない', () => {
    // slowTimeScale のカーブ自体が開始 1 → 中盤 slowScale → 終了 1 へ滑らかに変化する
    const dur = tuning.feel.slowDuration;
    const minS = tuning.feel.slowScale;
    expect(slowTimeScale(dur, tuning.feel)).toBeCloseTo(1, 5);
    expect(slowTimeScale(dur * 0.9, tuning.feel)).toBeLessThan(1);
    expect(slowTimeScale(dur * 0.9, tuning.feel)).toBeGreaterThan(minS);
    expect(slowTimeScale(dur * 0.65, tuning.feel)).toBeCloseTo(minS, 5);
    expect(slowTimeScale(dur * 0.2, tuning.feel)).toBeLessThan(1);
    expect(slowTimeScale(dur * 0.2, tuning.feel)).toBeGreaterThan(minS);
    expect(slowTimeScale(0, tuning.feel)).toBe(1);

    const sim = makeSim([
      ['obstacle', TRASH, 0, 30],
      // 1つ目を右へ避けた先の進路上に置き、スロー終了後のクールダウン中に左へ避ける
      ['obstacle', TRASH, 1.8, 55],
    ]);
    expect(tuning.feel.slowScale * tuning.feel.slowDuration * 40).toBeLessThan(15);
    expect(tuning.feel.slowCooldown * 40).toBeGreaterThan(25);
    let minScale = 1;
    let scaleAtSecond = 1;
    let misses = 0;
    let dodgedFirst = false;
    let dodgedSecond = false;
    let maxStepJump = 0;
    let prevScale = 1;
    for (let i = 0; i < 150; i++) {
      let flick: -1 | 0 | 1 = 0;
      if (!dodgedFirst && sim.sled.distance >= 20) {
        flick = 1;
        dodgedFirst = true;
      } else if (dodgedFirst && !dodgedSecond && sim.sled.distance >= 45) {
        flick = -1;
        dodgedSecond = true;
      }
      sim.step({ steer: 0, flick }, DT);
      minScale = Math.min(minScale, sim.timeScale);
      maxStepJump = Math.max(maxStepJump, Math.abs(sim.timeScale - prevScale));
      prevScale = sim.timeScale;
      for (const e of sim.events) {
        if (e.type !== 'nearMiss') continue;
        misses += 1;
        if (misses === 2) {
          scaleAtSecond = sim.timeScale;
        }
      }
      sim.events.length = 0;
    }
    expect(sim.score.crashes).toBe(0);
    expect(minScale).toBeCloseTo(minS, 3);
    // 1ステップあたりの変化が急激でない（一発で 1 → 0.45 へ飛ばない）
    expect(maxStepJump).toBeLessThan(0.25);
    expect(misses).toBe(2);
    expect(scaleAtSecond).toBe(1); // 2回目はクールダウン中
    expect(sim.timeScale).toBe(1);
  });
});

describe('コンボ', () => {
  it('[REQ-FEEL-03] 倍率は 5 コンボごとに +0.5、最大 3.0', () => {
    expect(comboMultiplier(0, tuning.score)).toBe(1);
    expect(comboMultiplier(4, tuning.score)).toBe(1);
    expect(comboMultiplier(5, tuning.score)).toBe(1.5);
    expect(comboMultiplier(19, tuning.score)).toBe(2.5);
    expect(comboMultiplier(20, tuning.score)).toBe(3);
    expect(comboMultiplier(999, tuning.score)).toBe(3);
  });

  it('[REQ-FEEL-03] コインでコンボが増え、倍率が掛かる', () => {
    const coins = Array.from(
      { length: 7 },
      (_, i) => ['coin', 'pickup.coin', 0, 20 + i * 4] as const,
    );
    const sim = makeSim(coins.map((c) => [...c]));
    run(sim, 1.5);
    expect(sim.score.combo).toBe(7);
    // 1〜5 枚目は 1.0 倍、6・7 枚目は 1.5 倍
    expect(sim.score.points).toBe(5 * 50 + 2 * 75);
  });

  it('[REQ-FEEL-03] 継続時間が切れるとコンボは 0', () => {
    const sim = makeSim([['coin', 'pickup.coin', 0, 20]]);
    run(sim, 1);
    expect(sim.score.combo).toBe(1);
    run(sim, tuning.score.comboTimeout + 0.1);
    expect(sim.score.combo).toBe(0);
    expect(sim.score.maxCombo).toBe(1);
  });

  it('[REQ-FEEL-03] 衝突するとコンボは 0', () => {
    const sim = makeSim([
      ['coin', 'pickup.coin', 0, 15],
      ['coin', 'pickup.coin', 0, 19],
      ['obstacle', TRASH, 0, 30],
    ]);
    run(sim, 1.5);
    expect(sim.score.crashes).toBe(1);
    expect(sim.score.combo).toBe(0);
    expect(sim.score.maxCombo).toBe(2);
  });
});

describe('ブースト', () => {
  it('[REQ-FEEL-04] ゲージが満タンになると自動でブーストし、速度が上乗せされる', () => {
    const sim2 = makeSim([['fuel', 'pickup.fuel', 0, 20]]);
    sim2.boostGauge = 0.8;
    let speedBefore = 0;
    for (let i = 0; i < 60; i++) {
      speedBefore = sim2.sled.speed;
      sim2.step(NO_INPUT, DT);
      if (sim2.events.some((e) => e.type === 'boost')) break;
    }
    expect(sim2.boosting).toBe(true);
    expect(sim2.sled.speed).toBeGreaterThan(speedBefore + tuning.feel.boostKick - 1);
  });

  it('[REQ-FEEL-05] ブースト中は巡航速度が上がり、衝突しても減速せず破壊する', () => {
    const sim = makeSim([['obstacle', 'obs.car', 0, 60]]);
    sim.boostGauge = 1;
    sim.step(NO_INPUT, DT);
    expect(sim.boosting).toBe(true);
    expect(sim.cruiseSpeed()).toBeCloseTo(40 * tuning.feel.boostCruiseMultiplier);
    run(sim, 1.5);
    expect(eventTypes(sim)).toContain('smash');
    expect(eventTypes(sim)).not.toContain('crash');
    expect(sim.score.smashes).toBe(1);
    expect(sim.sled.speed).toBeGreaterThan(45);
  });

  it('[REQ-FEEL-05] ゲージは時間で減り、0 になるとブーストが終わる', () => {
    const sim = makeSim([]);
    sim.boostGauge = 1;
    run(sim, tuning.feel.boostDuration / 2);
    expect(sim.boostGauge).toBeGreaterThan(0.4);
    expect(sim.boostGauge).toBeLessThan(0.6);
    run(sim, tuning.feel.boostDuration / 2 + 0.1);
    expect(sim.boosting).toBe(false);
    expect(sim.boostGauge).toBe(0);
    expect(eventTypes(sim)).toContain('boostEnd');
  });
});

describe('ジャンプとトリック', () => {
  it('[REQ-FEEL-06] ジャンプ台で跳び、重力で着地する。空中で低い障害物を越える', () => {
    const sim = makeSim([
      ['ramp', 'gimmick.ramp', 0, 20],
      ['obstacle', 'obs.traffic-cone', 0, 36],
    ]);
    let maxY = 0;
    for (let i = 0; i < 150; i++) {
      sim.step(NO_INPUT, DT);
      maxY = Math.max(maxY, sim.y);
    }
    expect(maxY).toBeGreaterThan(1.5);
    expect(eventTypes(sim)).toContain('jump');
    expect(eventTypes(sim)).toContain('land');
    expect(sim.airborne).toBe(false);
    expect(sim.y).toBe(0);
    expect(sim.score.crashes).toBe(0);
  });

  it('[REQ-FEEL-06] 空中でも左右に動ける', () => {
    const sim = makeSim([['ramp', 'gimmick.ramp', 0, 10]]);
    run(sim, 0.4);
    expect(sim.airborne).toBe(true);
    run(sim, 0.3, (i) => ({ steer: i === 0 ? 0.2 : 0, flick: 0 }));
    expect(sim.sled.x).toBeGreaterThan(1);
  });

  it('[REQ-FEEL-07] 空中で回転し、フリックで向きが変わり、着地でトリック得点', () => {
    const sim = makeSim([['ramp', 'gimmick.ramp', 0, 10]]);
    run(sim, 0.35);
    expect(sim.airborne).toBe(true);
    expect(sim.spin).toBeGreaterThan(0);
    run(sim, 0.1, (i) => ({ steer: 0, flick: i === 0 ? -1 : 0 }));
    expect(sim.spinDir).toBe(-1);
    run(sim, 1.5);
    const trick = sim.events.find((e) => e.type === 'trick');
    expect(trick).toBeDefined();
    expect(sim.score.tricks).toBe(1);
    expect(sim.score.points).toBe(tuning.score.trickBase);
  });

  it('[REQ-FEEL-08] 加速パネルで速度が上がり、その後巡航速度へ戻る', () => {
    const sim = makeSim([['boostPad', 'gimmick.boost-pad', 0, 10]]);
    let peak = 0;
    for (let i = 0; i < 60; i++) {
      sim.step(NO_INPUT, DT);
      peak = Math.max(peak, sim.sled.speed);
    }
    expect(eventTypes(sim)).toContain('boostPad');
    expect(peak).toBeGreaterThan(40 + tuning.feel.padBoost - 1);
    run(sim, 30);
    expect(sim.sled.speed).toBeLessThan(41);
  });
});

describe('決定性', () => {
  it('[REQ-SLED-18] 同じステージと同じ入力列なら、得点まで同じ結果になる', () => {
    const play = (): string => {
      const sim = makeSim([
        ['obstacle', TRASH, 1.3, 30],
        ['coin', 'pickup.coin', -1, 50],
        ['ramp', 'gimmick.ramp', 0, 80],
      ]);
      run(sim, 4, (i) => ({ steer: Math.sin(i / 20) * 0.01, flick: i === 150 ? 1 : 0 }));
      return JSON.stringify([sim.sled, sim.score, sim.y, sim.spin]);
    };
    expect(play()).toBe(play());
  });
});
