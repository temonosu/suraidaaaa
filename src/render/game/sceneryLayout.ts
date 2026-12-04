import type { AssetId } from '../../config/assets.ts';

/** タイル1枚の中での配置（タイルの手前端が z = 0、奥へ向かって負） */
export interface Placement {
  readonly id: AssetId;
  readonly x: number;
  readonly y?: number;
  readonly z: number;
  readonly rotationY?: number;
  /** variableLength のアセットの長さ */
  readonly length?: number;
  readonly tint?: number;
}

/**
 * 背景の各アセットの、横方向の半分の幅（m。配置の向きを反映した値）。
 * 道幅の外側に収まっているかを確かめるために使う（REQ-STAGE-08）。
 */
export const SCENERY_HALF_WIDTH: Readonly<Partial<Record<AssetId, number>>> = {
  'env.block-wall': 0.1, // 本番モデルの厚さ 0.2m の半分（仮アセットは 0.15m）
  'env.hedge': 0.3,
  'env.house': 3.5,
  'env.apartment': 4, // 90 度回して置くので、奥行 8m の半分
  'obs.utility-pole': 0.2,
  'obs.vending-machine': 0.4, // 90 度回して置くので、奥行 0.8m の半分
  'env.curve-mirror': 0.4,
  'env.wires': 0.05,
};

/** 道路に描く標示（道幅の内側にあってよい） */
export const ROAD_MARKINGS: ReadonlySet<AssetId> = new Set<AssetId>(['env.road-mark-stop']);

/** 一軒家の色合い（色違いを出す） */
const HOUSE_TINTS = [0xffffff, 0xf3e3ff, 0xffe9d6, 0xe3f0ff, 0xf0ffe6] as const;

/** 道の端から、塀・生け垣の中心までの距離 */
const WALL_OFFSET = 1.2;
/** 道の端から、家の手前の面までの距離 */
const HOUSE_OFFSET = 1.5;

/**
 * 住宅街のタイル1枚分の配置を作る（REQ-SETUP-17, REQ-STAGE-08）。
 * 決まった並びにして、毎回同じ見た目にする。すべて道幅の外側に置く（路面標示を除く）。
 */
export function buildTileLayout(tileLength: number, roadWidth: number): Placement[] {
  const half = roadWidth / 2;
  const out: Placement[] = [];
  const intersection = 6; // タイルの奥にある交差点の幅
  const streetEnd = tileLength - intersection;

  for (const side of [-1, 1] as const) {
    // 塀と生け垣。交差点の手前で途切れる。道との間は雪の路肩
    const wallX = side * (half + WALL_OFFSET);
    const wallLen = streetEnd * 0.55;
    const hedgeLen = streetEnd - wallLen;
    const first: AssetId = side < 0 ? 'env.block-wall' : 'env.hedge';
    const second: AssetId = side < 0 ? 'env.hedge' : 'env.block-wall';
    out.push({ id: first, x: wallX, z: -wallLen / 2, length: wallLen });
    out.push({ id: second, x: wallX, z: -(wallLen + hedgeLen / 2), length: hedgeLen });

    // 家並み（塀の外側）。1か所だけアパートにする
    const slots = Math.floor(streetEnd / 12);
    for (let i = 0; i < slots; i++) {
      const z = -(6 + i * 12);
      const isApartment = i === (side < 0 ? 2 : 1);
      if (isApartment) {
        out.push({
          id: 'env.apartment',
          x: side * (half + HOUSE_OFFSET + 4),
          z,
          rotationY: Math.PI / 2,
        });
      } else {
        const tint = HOUSE_TINTS[(i + (side > 0 ? 2 : 0)) % HOUSE_TINTS.length];
        out.push({
          id: 'env.house',
          x: side * (half + HOUSE_OFFSET + 3.5),
          z,
          ...(tint === undefined ? {} : { tint }),
        });
      }
    }

    // 電柱（30m 間隔）と、次の電柱までの電線。路肩に立てる
    const poleX = side * (half + 0.25);
    for (let z = -10; z > -tileLength; z -= 30) {
      out.push({ id: 'obs.utility-pole', x: poleX, z });
      out.push({ id: 'env.wires', x: poleX, z: z - 15, length: 30 });
    }
  }

  // 自販機（路肩に、道路を向けて置く）
  out.push({ id: 'obs.vending-machine', x: half + 0.45, z: -24, rotationY: -Math.PI / 2 });
  // 交差点の手前の「止まれ」とカーブミラー
  out.push({ id: 'env.road-mark-stop', x: -half / 2, y: 0.01, z: -(streetEnd - 2) });
  out.push({ id: 'env.curve-mirror', x: -(half + 0.45), z: -(streetEnd + 0.5) });
  return out;
}
