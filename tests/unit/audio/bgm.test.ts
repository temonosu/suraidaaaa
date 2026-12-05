import { statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bgmLevel, bgmPlan } from '../../../src/audio/bgmPlan.ts';
import { tuning } from '../../../src/config/tuning.ts';
import { SettingsStore, type KeyValueStore } from '../../../src/ui/storage.ts';

const a = tuning.audio;

class MemoryStore implements KeyValueStore {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

describe('BGM の流し方（008）', () => {
  it('[REQ-AUDIO-02] タイトルやリザルトからのカウントダウンで、頭から大きい音量で流し始める', () => {
    for (const prev of ['title', 'result'] as const) {
      const s = bgmPlan('countdown', prev, a);
      expect(s).toEqual({ play: true, restart: true, level: 'full', fade: a.fadeIn });
    }
  });

  it('[REQ-AUDIO-02] プレイ中とゴールは、頭に戻さず大きい音量のまま流す', () => {
    expect(bgmPlan('playing', 'countdown', a)).toMatchObject({
      play: true,
      restart: false,
      level: 'full',
    });
    expect(bgmPlan('goal', 'playing', a)).toMatchObject({
      play: true,
      restart: false,
      level: 'full',
    });
  });

  it('[REQ-AUDIO-02] リザルトでは音量を下げて流し続け、タイトルではフェードアウトして止める', () => {
    expect(bgmPlan('result', 'goal', a)).toEqual({
      play: true,
      restart: false,
      level: 'duck',
      fade: a.duckTime,
    });
    expect(bgmPlan('title', 'result', a)).toEqual({
      play: false,
      restart: false,
      level: 'off',
      fade: a.fadeOut,
    });
  });

  it('[REQ-AUDIO-03] 一時停止で止め、再開では頭に戻さず続きから流す', () => {
    expect(bgmPlan('paused', 'playing', a)).toEqual({
      play: false,
      restart: false,
      level: 'off',
      fade: a.pauseFade,
    });
    expect(bgmPlan('playing', 'paused', a)).toMatchObject({
      play: true,
      restart: false,
      level: 'full',
    });
    expect(bgmPlan('countdown', 'paused', a)).toMatchObject({
      play: true,
      restart: false,
      level: 'full',
    });
  });

  it('[REQ-AUDIO-04] 音量は 0〜1 で、効果音のための余裕を残し、リザルトでは下げる', () => {
    expect(bgmLevel('off', a)).toBe(0);
    expect(bgmLevel('full', a)).toBe(a.bgmVolume);
    expect(a.bgmVolume).toBeGreaterThan(0);
    expect(a.bgmVolume).toBeLessThanOrEqual(0.8);
    expect(bgmLevel('duck', a)).toBeGreaterThan(0);
    expect(bgmLevel('duck', a)).toBeLessThan(bgmLevel('full', a));
    for (const t of [a.fadeIn, a.fadeOut, a.duckTime, a.pauseFade]) expect(t).toBeGreaterThan(0);
  });

  it('[NFR-AUDIO-01] BGM のファイルは 2.5 MB 以下', () => {
    const size = statSync(
      new URL('../../../public/assets/audio/bgm-stage.mp3', import.meta.url),
    ).size;
    expect(size).toBeGreaterThan(100_000);
    expect(size).toBeLessThanOrEqual(2.5 * 1024 * 1024);
  });
});

describe('音の設定の保存（008）', () => {
  it('[REQ-AUDIO-05] 消した設定を保存し、次に開いたときに読み出す', () => {
    const mem = new MemoryStore();
    expect(new SettingsStore(mem).loadMuted()).toBe(false);
    new SettingsStore(mem).saveMuted(true);
    expect(new SettingsStore(mem).loadMuted()).toBe(true);
    new SettingsStore(mem).saveMuted(false);
    expect(new SettingsStore(mem).loadMuted()).toBe(false);
  });

  it('[REQ-AUDIO-05] 保存できない環境でも例外を投げず、メモリの値で続ける', () => {
    const throwing: KeyValueStore = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const s = new SettingsStore(throwing);
    expect(s.loadMuted()).toBe(false);
    s.saveMuted(true);
    expect(s.loadMuted()).toBe(true);
    const none = new SettingsStore(null);
    none.saveMuted(true);
    expect(none.loadMuted()).toBe(true);
  });
});
