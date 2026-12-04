import { describe, expect, it } from 'vitest';
import { lateralLimit } from '../../../../src/sim/sled/sledPhysics.ts';
import type { InputFrame } from '../../../../src/sim/types.ts';
import { NO_INPUT } from '../../../../src/sim/types.ts';
import { cloneTuning, DT, makeSim, placeSled, run } from './helpers.ts';

const steer = (v: number): InputFrame => ({ steer: v, flick: 0 });
const scrapes = (sim: ReturnType<typeof makeSim>) => sim.events.filter((e) => e.type === 'scrape');

describe('道の端への押し込み', () => {
  it('[REQ-FEEL-13] 端にいるときに端より先へ操作すると、その側の scrape を出す。速度は変わらない', () => {
    const sim = makeSim([]);
    const edge = lateralLimit(sim['t'].sled);
    placeSled(sim, edge);
    const speed = sim.sled.speed;
    sim.step(steer(0.1), DT); // 0.9 m 先へ
    const ev = scrapes(sim);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ type: 'scrape', side: 1 });
    expect(sim.sled.speed).toBeCloseTo(speed, 6);
    expect(sim.sled.x).toBe(edge);

    const left = makeSim([]);
    placeSled(left, -edge);
    left.step(steer(-0.1), DT);
    expect(scrapes(left)[0]).toMatchObject({ side: -1 });
  });

  it('[REQ-FEEL-13] 端から離れていれば、端に着いたときに出す', () => {
    const sim = makeSim([]);
    sim.step(steer(0.6), DT); // 5.4 m 右へ。端（3.1 m）を超える
    expect(scrapes(sim)).toHaveLength(0);
    let at = -1;
    for (let i = 1; i < 120 && at < 0; i++) {
      sim.events.length = 0;
      sim.step(NO_INPUT, DT);
      if (scrapes(sim).length > 0) at = i;
    }
    expect(at).toBeGreaterThan(0);
    const t = cloneTuning();
    expect(sim.sled.x).toBeGreaterThanOrEqual(lateralLimit(t.sled) - t.feel.scrapeEdgeZone);
  });

  it('[REQ-FEEL-13] 押し込みが足りない、端まで届かない、反対へ操作したときは出さない', () => {
    const t = cloneTuning();
    const edge = lateralLimit(t.sled);
    // 足りない：端にいて、わずかに押す
    const small = makeSim([], t);
    placeSled(small, edge);
    small.step(steer((t.feel.scrapeMinPush * 0.5) / t.sled.steerGain), DT);
    expect(scrapes(small)).toHaveLength(0);
    // 届かない：端の手前で止まる操作
    const short = makeSim([], t);
    short.step(steer(2 / t.sled.steerGain), DT);
    run(short, 1);
    expect(scrapes(short)).toHaveLength(0);
    // 反対へ：端の先へ押した直後に逆へ戻す
    const back = makeSim([], t);
    back.step(steer(0.6), DT);
    back.step(steer(-0.5), DT);
    run(back, 1);
    expect(scrapes(back)).toHaveLength(0);
  });

  it('[REQ-FEEL-13] 押し込み続けても、間隔より短くは繰り返さない', () => {
    const t = cloneTuning();
    const sim = makeSim([], t);
    placeSled(sim, lateralLimit(t.sled));
    run(sim, 1, () => steer(0.1));
    const count = scrapes(sim).length;
    expect(count).toBeGreaterThanOrEqual(2);
    expect(count).toBeLessThanOrEqual(Math.floor(1 / t.feel.scrapeInterval) + 1);
  });

  it('[REQ-FEEL-13] フリックで端へ押し込んでも出す', () => {
    const sim = makeSim([]);
    placeSled(sim, lateralLimit(sim['t'].sled));
    sim.step({ steer: 0, flick: 1 }, DT);
    expect(scrapes(sim)).toHaveLength(1);
  });
});
