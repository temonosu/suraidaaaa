import { describe, expect, it } from 'vitest';
import { tuning } from '../../../../src/config/tuning.ts';
import type { GameSim } from '../../../../src/sim/game/GameSim.ts';
import { NO_INPUT } from '../../../../src/sim/types.ts';
import { DT, makeSim } from './helpers.ts';

// ゴミ集積所：幅 1.2m。ソリの半幅 0.4 + 障害物の半幅 0.6 = 1.0m が接触の境目
const TRASH = 'obs.trash-station' as const;
/** 巡航速度（helpers の FLAT_STAGE）。ソリはこの速さから始まり、ほかに何もなければ変わらない */
const CRUISE = 40;
const { surgeSpeed, surgeTau } = tuning.feel;
/** ニアミスの画面効果の長さ（ひと伸びまでの待ち） */
const DELAY = Math.max(tuning.vfx.nearMissDuration, tuning.vfx.flashDuration);
/** ニアミスのステップから、ひと伸びのステップまでの数（ニアミスのステップでも時間が1回減る） */
const FIRE_AFTER = Math.ceil(DELAY / DT) - 1;

interface Trace {
  /** ステップごとの速度 */
  readonly speeds: number[];
  /** ニアミスが出たステップ */
  readonly misses: number[];
  /** 衝突が出たステップ */
  readonly crashes: number[];
}

function trace(sim: GameSim, seconds: number, onMiss?: (sim: GameSim) => void): Trace {
  const speeds: number[] = [];
  const misses: number[] = [];
  const crashes: number[] = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    sim.step(NO_INPUT, DT);
    for (const e of sim.events) {
      if (e.type === 'nearMiss') {
        misses.push(i);
        onMiss?.(sim);
      }
      if (e.type === 'crash') crashes.push(i);
    }
    sim.events.length = 0;
    speeds.push(sim.sled.speed);
  }
  return { speeds, misses, crashes };
}

/** 速度が 1 ステップで 1 m/s 以上上がったステップ */
const jumps = (speeds: readonly number[]): number[] =>
  speeds.flatMap((v, i) => (i > 0 && v - (speeds[i - 1] as number) > 1 ? [i] : []));

describe('ニアミスの後のひと伸び', () => {
  it('[REQ-FEEL-14] 画面効果が終わるまでは加速せず、終わると一瞬だけ加速して、すぐ元に戻る', () => {
    const sim = makeSim([['obstacle', TRASH, 1.3, 30]]);
    const { speeds, misses } = trace(sim, 4);
    expect(misses.length).toBe(1);
    const miss = misses[0] as number;
    const fire = miss + FIRE_AFTER;
    // 画面効果の間は巡航速度のまま
    for (let i = miss; i < fire; i++) expect(speeds[i]).toBeCloseTo(CRUISE, 6);
    // 終わると上乗せ（1回だけ）
    expect(jumps(speeds)).toEqual([fire]);
    expect((speeds[fire] as number) - CRUISE).toBeCloseTo(surgeSpeed, 1);
    // 時定数の 6 倍たつと、ほぼ元に戻る
    const later = fire + Math.ceil((6 * surgeTau) / DT);
    expect((speeds[later] as number) - CRUISE).toBeLessThan(surgeSpeed * 0.05);
    expect(sim.surgeSpeed).toBeLessThan(0.01);
    expect(sim.sled.speed).toBeCloseTo(CRUISE, 2);
  });

  it('[REQ-FEEL-14] 画面効果の間に続けてニアミスすると、最後の画面効果が終わったときに1回だけ加速する', () => {
    const sim = makeSim([
      ['obstacle', TRASH, 1.3, 30],
      ['obstacle', TRASH, -1.3, 40],
    ]);
    const { speeds, misses } = trace(sim, 4);
    expect(misses.length).toBe(2);
    const last = misses[1] as number;
    expect(jumps(speeds)).toEqual([last + FIRE_AFTER]);
  });

  it('[REQ-FEEL-14] 画面効果の間に衝突したら、ひと伸びは出ない', () => {
    const sim = makeSim([
      ['obstacle', TRASH, 1.3, 30],
      ['obstacle', TRASH, 0, 42],
    ]);
    const { speeds, misses, crashes } = trace(sim, 4);
    expect(misses.length).toBe(1);
    expect(crashes.length).toBe(1);
    expect(jumps(speeds)).toEqual([]);
    expect(sim.surgeTimer).toBe(0);
    expect(sim.surgeSpeed).toBe(0);
  });

  it('[REQ-FEEL-14] ゴールの後は加速しない', () => {
    const sim = makeSim([['obstacle', TRASH, 1.3, 30]]);
    const { speeds, misses } = trace(sim, 3, (s) => {
      s.finished = true;
    });
    expect(misses.length).toBe(1);
    expect(jumps(speeds)).toEqual([]);
  });
});
