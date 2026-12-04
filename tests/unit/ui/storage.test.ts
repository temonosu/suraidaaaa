import { describe, expect, it } from 'vitest';
import { BestStore, type KeyValueStore } from '../../../src/ui/storage.ts';

class MemoryStore implements KeyValueStore {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

const throwing: KeyValueStore = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
};

describe('自己ベストの保存', () => {
  it('[REQ-FLOW-08] 保存したものを、次に開いたとき（別のインスタンス）でも読める', () => {
    const store = new MemoryStore();
    expect(new BestStore(store).submit('stage1', { score: 9000, rank: 'A', time: 61.2 })).toBe(
      true,
    );
    expect(new BestStore(store).load('stage1')).toEqual({ score: 9000, rank: 'A', time: 61.2 });
    expect(new BestStore(store).load('other')).toBeNull();
  });

  it('[REQ-FLOW-08] 自己ベストより低いスコアでは更新しない', () => {
    const best = new BestStore(new MemoryStore());
    best.submit('stage1', { score: 9000, rank: 'A', time: 61 });
    expect(best.submit('stage1', { score: 8000, rank: 'A', time: 58 })).toBe(false);
    expect(best.submit('stage1', { score: 9500, rank: 'A', time: 63 })).toBe(true);
    expect(best.load('stage1')?.score).toBe(9500);
  });

  it('[REQ-FLOW-08] 保存領域が例外を投げても動き、そのプレイ中は記録を覚えている', () => {
    const best = new BestStore(throwing);
    expect(best.load('stage1')).toBeNull();
    expect(best.submit('stage1', { score: 100, rank: 'C', time: 90 })).toBe(true);
    expect(best.load('stage1')?.score).toBe(100);
    expect(new BestStore(null).load('stage1')).toBeNull();
  });

  it('[REQ-FLOW-08] 壊れたデータは無視する', () => {
    const store = new MemoryStore();
    store.setItem('jet-sled:best:stage1', '{"score":"x"}');
    expect(new BestStore(store).load('stage1')).toBeNull();
    store.setItem('jet-sled:best:stage1', 'not json');
    expect(new BestStore(store).load('stage1')).toBeNull();
  });
});
