/**
 * アセットIDの一覧と、sim が使う当たり判定（REQ-SETUP-14）。
 * 正は specs/steering/assets.md。値を変えるときは先に assets.md を直す。
 * このファイルは sim からも使うため、three や DOM に依存してはいけない。
 */

export const ASSET_IDS = [
  'player.sled',
  'player.rider',
  'player.jet',
  'obs.kei-truck',
  'obs.car',
  'obs.utility-pole',
  'obs.vending-machine',
  'obs.traffic-cone',
  'obs.construction-sign',
  'obs.trash-station',
  'obs.bicycle',
  'pickup.coin',
  'pickup.fuel',
  'gimmick.ramp',
  'gimmick.boost-pad',
  'gimmick.goal-gate',
  'env.road',
  'env.road-mark-stop',
  'env.block-wall',
  'env.house',
  'env.apartment',
  'env.hedge',
  'env.curve-mirror',
  'env.wires',
  'env.snow-ground',
  'env.tree',
  'env.house-warm',
  'env.house-modern',
  'env.house-japanese',
  'env.house-compact',
  'env.convenience-store',
  'env.shop-retro',
] as const;

export type AssetId = (typeof ASSET_IDS)[number];

export const ASSET_CATEGORIES = ['player', 'obs', 'pickup', 'gimmick', 'env'] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

/** [幅 X, 高さ Y, 奥行 Z]（m） */
export type Size3 = readonly [number, number, number];

export type Collider =
  | { readonly kind: 'box'; readonly size: Size3 }
  | { readonly kind: 'cylinder'; readonly radius: number; readonly height: number }
  | { readonly kind: 'sphere'; readonly radius: number }
  /** 乗ると発動する範囲 */
  | { readonly kind: 'trigger'; readonly size: Size3 }
  /** 通過判定の面 */
  | { readonly kind: 'gate'; readonly width: number; readonly height: number };

export interface AssetDef {
  readonly id: AssetId;
  readonly category: AssetCategory;
  /** 背景など、ぶつからないものは null */
  readonly collider: Collider | null;
  /** ブロック塀など、Z 方向の長さを配置時に決めるもの */
  readonly variableLength: boolean;
}

const box = (w: number, h: number, d: number): Collider => ({ kind: 'box', size: [w, h, d] });
const cylinder = (radius: number, height: number): Collider => ({
  kind: 'cylinder',
  radius,
  height,
});
const sphere = (radius: number): Collider => ({ kind: 'sphere', radius });
const trigger = (w: number, h: number, d: number): Collider => ({
  kind: 'trigger',
  size: [w, h, d],
});

const COLLIDERS: Readonly<Record<AssetId, Collider | null>> = {
  'player.sled': box(0.8, 0.6, 1.8),
  'player.rider': null, // ソリに含む
  'player.jet': null,
  'obs.kei-truck': box(1.5, 1.8, 3.4),
  'obs.car': box(1.7, 1.5, 4.4),
  'obs.utility-pole': cylinder(0.2, 10),
  'obs.vending-machine': box(1.0, 1.8, 0.8),
  'obs.traffic-cone': cylinder(0.2, 0.7),
  'obs.construction-sign': box(1.2, 1.4, 0.4),
  'obs.trash-station': box(1.2, 1.0, 1.0),
  'obs.bicycle': box(0.6, 1.0, 1.7),
  'pickup.coin': sphere(0.6),
  'pickup.fuel': sphere(0.7),
  'gimmick.ramp': trigger(3.0, 1.2, 4.0),
  'gimmick.boost-pad': trigger(2.0, 0.5, 3.0),
  'gimmick.goal-gate': { kind: 'gate', width: 8, height: 5 },
  'env.road': null,
  'env.road-mark-stop': null,
  'env.block-wall': null,
  'env.house': null,
  'env.apartment': null,
  'env.hedge': null,
  'env.curve-mirror': null,
  'env.wires': null,
  'env.snow-ground': null,
  'env.tree': null,
  'env.house-warm': null,
  'env.house-modern': null,
  'env.house-japanese': null,
  'env.house-compact': null,
  'env.convenience-store': null,
  'env.shop-retro': null,
};

const VARIABLE_LENGTH: ReadonlySet<AssetId> = new Set<AssetId>([
  'env.block-wall',
  'env.hedge',
  'env.wires',
]);

/** ID の接頭辞（`obs.` など）からカテゴリを求める */
export function categoryOf(id: AssetId): AssetCategory {
  const prefix = id.slice(0, id.indexOf('.'));
  const category = ASSET_CATEGORIES.find((c) => c === prefix);
  if (!category) throw new Error(`アセットIDの接頭辞が不正です: ${id}`);
  return category;
}

export function isAssetId(value: string): value is AssetId {
  return (ASSET_IDS as readonly string[]).includes(value);
}

export const ASSETS: Readonly<Record<AssetId, AssetDef>> = Object.fromEntries(
  ASSET_IDS.map((id) => [
    id,
    {
      id,
      category: categoryOf(id),
      collider: COLLIDERS[id],
      variableLength: VARIABLE_LENGTH.has(id),
    },
  ]),
) as Record<AssetId, AssetDef>;
