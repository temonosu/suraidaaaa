import type { SnowTuning } from '../../config/tuning.ts';

/**
 * 道の両脇の雪の土手と、一段高い道の外の雪（REQ-SNOW-05。012 design「雪の厚み」）。
 * three に依存しない純粋な関数。
 */

const smoothstep = (a: number, b: number, x: number): number => {
  const u = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return u * u * (3 - 2 * u);
};

type BankTuning = Pick<SnowTuning, 'bankHeight' | 'bankCrest' | 'bankWidth' | 'fieldHeight'>;

/** 道の端からの距離 d（m）での雪の高さ（m）。jitter は場所ごとの土手の高さの倍率 */
export function bankHeight(d: number, jitter: number, t: BankTuning): number {
  const c = t.bankCrest;
  const w = Math.max(t.bankWidth, c + 1e-3);
  const h = t.bankHeight * jitter;
  const f = t.fieldHeight;
  if (d <= 0) return 0;
  if (d <= c) {
    const k = 1 - d / c;
    return h * (1 - k * k);
  }
  return f + (h - f) * (1 - smoothstep(c, w, d));
}

/** 頂点を置く、道の端からの距離（m）。最後は地面の端 */
export function bankOffsets(
  t: BankTuning,
  roadHalfWidth: number,
  groundHalfWidth: number,
): number[] {
  const c = t.bankCrest;
  const w = Math.max(t.bankWidth, c + 1e-3);
  const far = groundHalfWidth - roadHalfWidth;
  // W より外は吹きだまり（REQ-SNOW-09）の形を出すための列
  const out = [
    0,
    0.35 * c,
    0.7 * c,
    c,
    c + 0.45 * (w - c),
    w,
    w + 1.5,
    w + 4,
    w + 8,
    w + 14,
    w + 24,
  ];
  return [...out.filter((d) => d < far), far];
}

const hash1 = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const noise1 = (x: number): number => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash1(i);
  return a + (hash1(i + 1) - a) * u;
};

/** 道に沿った距離 s での土手の高さの倍率（1 ± amount）。左右で別の値 */
export function bankJitter(s: number, side: -1 | 1, amount: number): number {
  const o = side > 0 ? 917.3 : 0;
  const n = (noise1(s * 0.09 + o) + 0.5 * noise1(s * 0.23 + o + 41.7)) / 1.5;
  return 1 + amount * (2 * n - 1);
}
