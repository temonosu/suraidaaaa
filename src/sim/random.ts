/**
 * シード付きの疑似乱数（mulberry32）。sim では Math.random を使わない（REQ-STAGE-02）。
 */
export interface Rng {
  /** 0 以上 1 未満 */
  next(): number;
  /** min 以上 max 未満 */
  range(min: number, max: number): number;
  /** 重み付きで1つ選ぶ。重みがすべて 0 以下なら undefined */
  pick<T extends string>(weights: Partial<Record<T, number>>): T | undefined;
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    pick<T extends string>(weights: Partial<Record<T, number>>): T | undefined {
      // キーの順番に依存しないよう、名前順に並べてから選ぶ
      const entries = (Object.entries(weights) as [T, number][])
        .filter(([, w]) => w > 0)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      const total = entries.reduce((sum, [, w]) => sum + w, 0);
      if (total <= 0) return undefined;
      let r = next() * total;
      for (const [key, w] of entries) {
        r -= w;
        if (r < 0) return key;
      }
      return entries[entries.length - 1]?.[0];
    },
  };
}
