import { describe, expect, it } from 'vitest';
import {
  CRUNCH_COARSE,
  CRUNCH_FINE,
  fillBrown,
  fillCrunch,
  fillPink,
  fillWhite,
  foldLoop,
} from '../../../src/audio/synth/buffers.ts';
import {
  coinPitch,
  countdownCue,
  cueForEvent,
  goalCue,
  rankCue,
  type CueContext,
} from '../../../src/audio/sfx/cues.ts';
import {
  createJetMix,
  createSnowMix,
  grainNoise,
  jetMix,
  landPress,
  landStrength,
  snowMix,
  type MixInput,
} from '../../../src/audio/sfx/mix.ts';
import { tuning } from '../../../src/config/tuning.ts';
import type { GameEvent } from '../../../src/sim/game/events.ts';

const a = tuning.audio;

function input(over: Partial<MixInput> = {}): MixInput {
  return {
    phase: 'playing',
    speed: 40,
    timeScale: 1,
    vx: 0,
    maxVx: tuning.sled.maxLateralSpeed,
    airborne: false,
    boosting: false,
    sharp: false,
    distance: 100,
    landPress: 0,
    ...over,
  };
}

const snow = (over: Partial<MixInput> = {}) => ({ ...snowMix(input(over), a, createSnowMix()) });
const jet = (over: Partial<MixInput> = {}) => ({ ...jetMix(input(over), a, createJetMix()) });

describe('雪を押し固めて進む音（008）', () => {
  it('[REQ-AUDIO-06] 速いほど擦れる音が大きく明るくなり、押し固める音が粗から細へ移る', () => {
    const slow = snow({ speed: 14 });
    const fast = snow({ speed: 65 });
    expect(fast.hush).toBeGreaterThan(slow.hush);
    expect(fast.hushCutoff).toBeGreaterThan(slow.hushCutoff);
    expect(slow.coarse).toBeGreaterThan(slow.fine);
    expect(fast.fine).toBeGreaterThan(fast.coarse);
    expect(fast.crunchRate).toBeGreaterThan(slow.crunchRate);
    expect(fast.crunchCenter).toBeGreaterThan(slow.crunchCenter);
  });

  it('[REQ-AUDIO-06] 止まっているとき、浮いているとき、雪の上を進まない画面では鳴らない', () => {
    const zero = (m: ReturnType<typeof snow>) => m.hush + m.coarse + m.fine + m.rumble + m.spray;
    expect(zero(snow({ speed: 0 }))).toBe(0);
    expect(zero(snow({ airborne: true }))).toBe(0);
    for (const phase of ['title', 'countdown', 'paused', 'result'] as const) {
      expect(zero(snow({ phase }))).toBe(0);
    }
    expect(zero(snow({ phase: 'goal' }))).toBeGreaterThan(0);
  });

  it('[REQ-AUDIO-06] スローのときは、ゲーム内の速さに合わせて遅く暗くなる', () => {
    const normal = snow({ speed: 50 });
    const slow = snow({ speed: 50, timeScale: 0.45 });
    expect(slow.hushCutoff).toBeLessThan(normal.hushCutoff);
    expect(slow.crunchRate).toBeLessThan(normal.crunchRate);
  });

  it('[REQ-AUDIO-06] 横へ動くと、動いた側から雪しぶきの音が鳴る', () => {
    expect(snow({ vx: 0 }).spray).toBe(0);
    const max = tuning.sled.maxLateralSpeed;
    const right = snow({ vx: max * 0.5 });
    const left = snow({ vx: -max * 0.5 });
    expect(right.spray).toBeGreaterThan(0);
    expect(snow({ vx: max }).spray).toBeGreaterThan(right.spray);
    // 急旋回中は雪を強く削る（002 REQ-SLED-20）
    expect(snow({ vx: max, sharp: true }).spray).toBeGreaterThan(snow({ vx: max }).spray);
    expect(snow({ sharp: true }).coarse).toBeGreaterThan(snow().coarse);
    expect(right.sprayPan).toBeGreaterThan(0);
    expect(left.sprayPan).toBeLessThan(0);
  });

  it('[REQ-AUDIO-06] 路面の固さのむらは距離で決まり、0..1 でなめらかに変わる', () => {
    let prev = grainNoise(0);
    for (let d = 0; d < 50; d += 0.01) {
      const n = grainNoise(d);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
      expect(Math.abs(n - prev)).toBeLessThan(0.05);
      prev = n;
    }
    expect(grainNoise(12.34)).toBe(grainNoise(12.34));
    expect(snow({ distance: 3 }).coarse).not.toBe(snow({ distance: 3.9 }).coarse);
  });

  it('[REQ-AUDIO-07] 着地の強さは浮いていた時間で強くなって上限で止まり、沈み込みは時間で消える', () => {
    expect(landStrength(0, a)).toBe(0.25);
    expect(landStrength(a.landAirMax * 0.6, a)).toBeCloseTo(0.6);
    expect(landStrength(a.landAirMax * 3, a)).toBe(1);
    expect(landPress(1, 0, a)).toBe(1);
    expect(landPress(1, a.landDecay, a)).toBeCloseTo(Math.exp(-1));
    expect(landPress(1, Infinity, a)).toBe(0);
    const pressed = snow({ landPress: 1 });
    const normal = snow();
    expect(pressed.rumble).toBeGreaterThan(normal.rumble);
    expect(pressed.coarse + pressed.fine).toBeGreaterThan(normal.coarse + normal.fine);
  });
});

describe('ジェット音と風（008）', () => {
  it('[REQ-AUDIO-08] カウントダウンはアイドリング、走ると速いほど大きく高い', () => {
    const idle = jet({ phase: 'countdown' });
    expect(idle.roar).toBeGreaterThan(0);
    expect(idle.wind).toBe(0);
    const slow = jet({ speed: 15 });
    const fast = jet({ speed: 65 });
    expect(fast.roar).toBeGreaterThan(slow.roar);
    expect(fast.whineFreq).toBeGreaterThan(slow.whineFreq);
    expect(fast.wind).toBeGreaterThan(slow.wind);
    expect(slow.roar).toBeGreaterThan(idle.roar);
  });

  it('[REQ-AUDIO-08] ブースト中はさらに大きく明るく、アフターバーナーが鳴る。浮くと風が強まる', () => {
    const normal = jet();
    const boost = jet({ boosting: true });
    expect(boost.roar).toBeGreaterThan(normal.roar);
    expect(boost.roarCutoff).toBeGreaterThan(normal.roarCutoff);
    expect(normal.burner).toBe(0);
    expect(boost.burner).toBeGreaterThan(0);
    expect(jet({ airborne: true }).wind).toBeGreaterThan(normal.wind);
  });

  it('[REQ-AUDIO-08] 一時停止・リザルト・タイトルでは鳴らさない', () => {
    for (const phase of ['title', 'paused', 'result'] as const) {
      const m = jet({ phase });
      expect(m.roar + m.whine + m.burner + m.wind).toBe(0);
    }
  });
});

const ctx: CueContext = {
  combo: 0,
  sledX: 0,
  landStrength: 0.7,
  entityX: (id) => (id === 1 ? 2 : id === 2 ? -2 : null),
};

describe('一度だけ鳴る音（008）', () => {
  const events: GameEvent[] = [
    { type: 'crash', entityId: 1, speedBefore: 40 },
    { type: 'pickup', entityId: 1, kind: 'coin', points: 10 },
    { type: 'pickup', entityId: 1, kind: 'fuel', points: 10 },
    { type: 'smash', entityId: 1, speedBefore: 40, points: 10 },
    { type: 'nearMiss', entityId: 1, points: 10 },
    { type: 'boost' },
    { type: 'boostEnd' },
    { type: 'jump', entityId: 1 },
    { type: 'land' },
    { type: 'hop' },
    { type: 'trick', turns: 2, points: 10 },
    { type: 'boostPad', entityId: 1 },
    { type: 'surge' },
    { type: 'scrape', side: 1, push: 0.3 },
  ];

  it('[REQ-AUDIO-09][REQ-AUDIO-10] ゴール以外のすべてのイベントに音があり、強さは 0..1、左右は −1..1', () => {
    for (const ev of events) {
      const c = cueForEvent(ev, ctx, a);
      expect(c, ev.type).not.toBeNull();
      expect(c!.gain).toBeGreaterThan(0);
      expect(c!.gain).toBeLessThanOrEqual(1);
      expect(Math.abs(c!.pan)).toBeLessThanOrEqual(1);
    }
    expect(cueForEvent({ type: 'goal', time: 10 }, ctx, a)).toBeNull();
  });

  it('[REQ-AUDIO-07] 着地の音の強さは、浮いていた時間からの強さ', () => {
    expect(cueForEvent({ type: 'land' }, ctx, a)).toMatchObject({ kind: 'land', gain: 0.7 });
  });

  it('[REQ-AUDIO-09] 衝突は速いほど強く、押し込みは押し込んだ側から鳴る', () => {
    const slow = cueForEvent({ type: 'crash', entityId: 1, speedBefore: 10 }, ctx, a)!;
    const fast = cueForEvent({ type: 'crash', entityId: 1, speedBefore: 60 }, ctx, a)!;
    expect(fast.gain).toBeGreaterThan(slow.gain);
    expect(cueForEvent({ type: 'scrape', side: -1, push: 0.3 }, ctx, a)!.pan).toBeLessThan(0);
    expect(cueForEvent({ type: 'scrape', side: 1, push: 0.3 }, ctx, a)!.pan).toBeGreaterThan(0);
  });

  it('[REQ-AUDIO-10] ニアミスはすれ違った側から、トリックは回った数の音の並び', () => {
    expect(cueForEvent({ type: 'nearMiss', entityId: 1, points: 1 }, ctx, a)!.pan).toBeGreaterThan(
      0,
    );
    expect(cueForEvent({ type: 'nearMiss', entityId: 2, points: 1 }, ctx, a)!.pan).toBeLessThan(0);
    expect(cueForEvent({ type: 'nearMiss', entityId: 9, points: 1 }, ctx, a)!.pan).toBe(0);
    expect(cueForEvent({ type: 'trick', turns: 3, points: 1 }, ctx, a)).toMatchObject({
      kind: 'trick',
      n: 3,
    });
  });

  it('[REQ-AUDIO-10] コインの音はコンボが続くほど半音ずつ高くなり、上限で止まる', () => {
    expect(coinPitch(0, a)).toBe(1);
    expect(coinPitch(1, a)).toBeCloseTo(Math.pow(2, 1 / 12));
    expect(coinPitch(a.coinStepMax, a)).toBeCloseTo(Math.pow(2, a.coinStepMax / 12));
    expect(coinPitch(a.coinStepMax + 20, a)).toBe(coinPitch(a.coinStepMax, a));
    const c = cueForEvent(
      { type: 'pickup', entityId: 1, kind: 'coin', points: 1 },
      { ...ctx, combo: 3 },
      a,
    );
    expect(c!.pitch).toBeCloseTo(Math.pow(2, 3 / 12));
  });

  it('[REQ-AUDIO-11] カウントダウンは 3・2・1 と GO! で別の音、ゴールとランクにも音がある', () => {
    for (const l of ['3', '2', '1']) expect(countdownCue(l)?.kind).toBe('count');
    expect(countdownCue('GO!')?.kind).toBe('go');
    expect(countdownCue('')).toBeNull();
    expect(goalCue().kind).toBe('goal');
    expect(rankCue('S').n).toBe(3);
    expect(rankCue('A').n).toBe(2);
    expect(rankCue('B').n).toBe(1);
    expect(rankCue('C').n).toBe(0);
  });

  it('[REQ-AUDIO-12] 効果音の調整値は範囲内で、効果音が BGM より前に聞こえる', () => {
    for (const v of [a.sfxVolume, a.snowVolume, a.jetVolume, a.windVolume, a.cueVolume]) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(1.5);
    }
    expect(a.sfxVolume).toBeGreaterThan(a.bgmVolume);
    expect(a.sfxSpeedHigh).toBeGreaterThan(a.sfxSpeedLow);
    expect(a.voiceLimit).toBeGreaterThanOrEqual(4);
    expect(a.airFade).toBeLessThan(0.1);
  });
});

describe('合成の素材（008）', () => {
  const SR = 48000;

  it('[NFR-AUDIO-02][REQ-AUDIO-06] 押し固める音は同じ種で同じになり、範囲内で、細のほうが粒が多い', () => {
    const a1 = new Float32Array(SR);
    const a2 = new Float32Array(SR);
    const nCoarse = fillCrunch(a1, SR, CRUNCH_COARSE, 7);
    fillCrunch(a2, SR, CRUNCH_COARSE, 7);
    expect(a2).toEqual(a1);
    const fine = new Float32Array(SR);
    const nFine = fillCrunch(fine, SR, CRUNCH_FINE, 7);
    expect(nFine).toBeGreaterThan(nCoarse * 3);
    let peak = 0;
    let energy = 0;
    for (const v of a1) {
      peak = Math.max(peak, Math.abs(v));
      energy += v * v;
    }
    expect(peak).toBeCloseTo(0.9, 5);
    expect(energy).toBeGreaterThan(0);
  });

  it('[NFR-AUDIO-02] ノイズの素材は 0 でなく、ピークが 0.9 で、平均がほぼ 0', () => {
    for (const fill of [fillWhite, fillPink, fillBrown]) {
      const d = new Float32Array(SR);
      fill(d, 3);
      let peak = 0;
      let sum = 0;
      for (const v of d) {
        peak = Math.max(peak, Math.abs(v));
        sum += v;
      }
      expect(peak).toBeCloseTo(0.9, 5);
      expect(Math.abs(sum / d.length)).toBeLessThan(0.05);
    }
  });

  it('[REQ-AUDIO-06] ループの継ぎ目は、元の隣り合った値どうしでつながる', () => {
    const work = new Float32Array(20).map((_, i) => i);
    const out = new Float32Array(16);
    foldLoop(work, out);
    // 終わり（15）から頭へは、work の 15 → 16 の続きになる
    expect(out[15]).toBe(15);
    expect(out[0]).toBe(16);
    expect(out[3]).toBeCloseTo(3 * 0.75 + 19 * 0.25);
    expect(out[4]).toBe(4);
  });
});
