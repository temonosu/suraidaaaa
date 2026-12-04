import type { AssetId } from '../../config/assets.ts';
import type { SceneryTuning } from '../../config/tuning.ts';

/**
 * 街並みのタイルの種類（REQ-STAGE-09, 10。004 design「交差点と横道、区画の変化」）。
 * three・DOM に依存しない純粋な関数。タイル番号だけで決まる（毎回同じ見た目）。
 */

export type LotKind = 'houses' | 'parking' | 'park' | 'shops';

export interface SideKind {
  /** タイルの奥の端に、この側へ延びる横道があるか */
  readonly street: boolean;
  readonly lot: LotKind;
  /** 家並みの中でアパートにする枠（0〜3）。-1 ならなし */
  readonly apartment: number;
  /** 自販機を置く位置（タイルの手前の端からの距離 m）。-1 ならなし */
  readonly vending: number;
}

export interface TileKind {
  readonly left: SideKind;
  readonly right: SideKind;
}

export type TownTuning = Pick<
  SceneryTuning,
  'tileLength' | 'streetRate' | 'streetWidth' | 'parkingRate' | 'parkRate' | 'shopsRate'
>;

/** これまでの見た目（両側に横道、両側とも家並み）。デモシーンと、種類を指定しないときに使う */
export const DEFAULT_TILE: TileKind = {
  left: { street: true, lot: 'houses', apartment: 2, vending: -1 },
  right: { street: true, lot: 'houses', apartment: 1, vending: 24 },
};

/** 0..1 の決まった値（タイル番号 n と、使い道ごとの番号 k から） */
export function townHash(n: number, k: number): number {
  const x = Math.sin(n * 91.345 + k * 47.853 + 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** 自販機を置ける位置（タイルの手前の端からの距離 m） */
const VENDING_SPOTS = [8, 18, 24, 32] as const;

function sideKind(n: number, side: -1 | 1, t: TownTuning): SideKind {
  const o = side < 0 ? 0 : 10;
  const street = townHash(n, o + 1) < t.streetRate;
  const r = townHash(n, o + 2);
  const lot: LotKind =
    r < t.parkingRate
      ? 'parking'
      : r < t.parkingRate + t.parkRate
        ? 'park'
        : r < t.parkingRate + t.parkRate + t.shopsRate
          ? 'shops'
          : 'houses';
  const apartment = townHash(n, o + 3) < 0.45 ? Math.floor(townHash(n, o + 4) * 4) : -1;
  const vending =
    lot === 'houses' && townHash(n, o + 5) < 0.35
      ? (VENDING_SPOTS[Math.floor(townHash(n, o + 6) * VENDING_SPOTS.length)] ?? -1)
      : -1;
  return { street, lot, apartment, vending };
}

/** 横道を作らないタイルか（陸橋・立体交差の区間。011 REQ-COURSE-11）。省略時はどのタイルも作れる */
export type StreetBlock = (n: number) => boolean;

/** タイル番号 n の種類。blocked のタイルには横道を作らない */
export function tileKind(n: number, t: TownTuning, blocked?: StreetBlock): TileKind {
  const k = { left: sideKind(n, -1, t), right: sideKind(n, 1, t) };
  if (!blocked?.(n)) return k;
  return { left: { ...k.left, street: false }, right: { ...k.right, street: false } };
}

/**
 * 区間 [from, to] の前後 margin m に横道が掛かるタイルを、横道なしにする（陸橋・立体交差の区間）
 */
export function blockStreetsIn(
  spans: readonly { readonly from: number; readonly to: number }[],
  t: TownTuning,
  margin = 10,
): StreetBlock {
  return (n) => {
    const r = streetRange(n, t);
    return spans.some((k) => r.to > k.from - margin && r.from < k.to + margin);
  };
}

/** 種類を表す文字列（同じ配置を使い回すためのキー） */
export function tileKindKey(k: TileKind): string {
  const side = (s: SideKind): string => `${s.street ? 1 : 0}${s.lot}${s.apartment}/${s.vending}`;
  return `${side(k.left)}|${side(k.right)}`;
}

/** タイル番号 n の横道が横切る、道に沿った距離の範囲 [from, to]（m） */
export function streetRange(n: number, t: TownTuning): { from: number; to: number } {
  const to = (n + 1) * t.tileLength - 0.5;
  return { from: to - t.streetWidth, to };
}

const smoothstep = (a: number, b: number, x: number): number => {
  const u = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return u * u * (3 - 2 * u);
};

/** 横道の切れ目の、外へ戻るまでの長さ（m） */
const CUT_EDGE = 1;

/**
 * 道に沿った距離 s、側 side で、横道がどれだけ横切っているか（横道とその外 0.5m で 1、さらに外へ 1m かけて 0）。
 * 土手と道の外の雪を、横道の所で下げるのに使う（012 REQ-SNOW-05）
 */
export function streetCut(s: number, side: -1 | 1, t: TownTuning, blocked?: StreetBlock): number {
  const n = Math.floor(s / t.tileLength);
  let cut = 0;
  // 横道はタイルの奥の端にあるので、隣のタイルの横道も切れ目の範囲に入りうる
  for (const m of [n - 1, n, n + 1]) {
    const k = tileKind(m, t, blocked);
    if (!(side < 0 ? k.left : k.right).street) continue;
    const { from, to } = streetRange(m, t);
    // 横道の幅より 0.5m 広く切り、そこから 1m かけて戻す（地面の行は 2m ごとなので、横道の端まで下がるように）
    const inside =
      smoothstep(from - 0.5 - CUT_EDGE, from - 0.5, s) *
      (1 - smoothstep(to + 0.5, to + 0.5 + CUT_EDGE, s));
    cut = Math.max(cut, inside);
  }
  return cut;
}

/** 一軒家の種類（REQ-STAGE-11）。配置の `env.house` を、置くときにこのどれかに差し替える */
export const HOUSE_VARIANTS: readonly AssetId[] = [
  'env.house',
  'env.house-warm',
  'env.house-modern',
  'env.house-japanese',
  'env.house-compact',
];

/**
 * タイル n の側 side で i 番目の一軒家の種類（HOUSE_VARIANTS の番号）。
 * prev は i − 1 番目の種類。前の家と同じ種類にはしない
 */
export function houseVariant(n: number, side: -1 | 1, i: number, prev: number): number {
  const len = HOUSE_VARIANTS.length;
  const h = townHash(n, 100 + (side < 0 ? 0 : 50) + i);
  if (prev < 0) return Math.floor(h * len) % len;
  return (prev + 1 + Math.floor(h * (len - 1))) % len;
}
