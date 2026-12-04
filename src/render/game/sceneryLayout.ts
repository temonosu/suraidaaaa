import type { AssetId } from '../../config/assets.ts';
import { DEFAULT_TILE, type SideKind, type TileKind } from './town.ts';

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
 * 背景の各アセットの、回していないときの [横の半幅, 奥行の半分]（m）。
 * 道幅の外側に収まっているか、重なっていないかを確かめるために使う（REQ-STAGE-08〜11）。
 * 一軒家（`env.house`）は、置くときに家の種類（town.ts の houseVariant）に差し替えるので、どの種類でも収まる大きさにする。
 */
export const SCENERY_FOOTPRINT: Readonly<Partial<Record<AssetId, readonly [number, number]>>> = {
  'env.block-wall': [0.1, 0], // 本番モデルの厚さ 0.2m の半分（仮アセットは 0.15m）。長さは length
  'env.hedge': [0.3, 0],
  'env.house': [4.1, 4.9],
  'env.house-warm': [3.9, 4.75],
  'env.house-modern': [3.65, 4.75],
  'env.house-japanese': [4.1, 4.45],
  'env.house-compact': [2.25, 4.35],
  'env.apartment': [6.2, 4.2],
  'env.convenience-store': [4.6, 3.95],
  'env.shop-retro': [3.4, 4.25],
  'obs.utility-pole': [0.2, 0.2],
  'obs.vending-machine': [0.5, 0.4],
  'env.curve-mirror': [0.4, 0.4],
  'env.wires': [0.05, 0], // 高い所にあるので、腕金と同じく道の上にかかってよい（電柱の位置で測る）
  'env.tree': [1.4, 1.4],
  'obs.car': [0.85, 2.2],
  'obs.kei-truck': [0.75, 1.7],
};

/** 90 度（または 270 度）回して置いたか */
export function isTurned(p: Placement): boolean {
  return Math.abs(Math.sin(p.rotationY ?? 0)) > 0.5;
}

/** 配置したときの横（x）方向の半幅（m）。長さ可変の部品を回したときは長さの半分 */
export function placementHalfX(p: Placement): number {
  const [w, d] = SCENERY_FOOTPRINT[p.id] ?? [0, 0];
  if (!isTurned(p)) return w;
  return p.length !== undefined ? p.length / 2 : d;
}

/** 道路に描く標示（道幅の内側にあってよい） */
export const ROAD_MARKINGS: ReadonlySet<AssetId> = new Set<AssetId>(['env.road-mark-stop']);

/** 一軒家の色合い（色違いを出す） */
const HOUSE_TINTS = [0xffffff, 0xf3e3ff, 0xffe9d6, 0xe3f0ff, 0xf0ffe6] as const;

/** 道の端から、塀・生け垣の中心までの距離 */
const WALL_OFFSET = 1.2;
/** 道の端から、家の手前の面までの距離 */
const HOUSE_OFFSET = 1.5;
/** 走る道沿いの家並みの、道の端から家の中心までの距離（道を向けた家の奥行の半分 4.9m を足す） */
const MAIN_HOUSE_X = 6.5;
/** 家並みの間隔 */
const HOUSE_STEP = 12;
/** 横道の家並みで、走る道の端からいちばん近い家の中心までの距離（走る道沿いの家と重ならない） */
const STREET_HOUSE_FROM = 16;
/** 横道の家並みの間隔 */
const STREET_HOUSE_STEP = 10;
/** 横道の家並みの、横道の端から家の中心までの距離 */
const STREET_HOUSE_BACK = HOUSE_OFFSET + 4.9;
/** 奥の家並みの、道の端から家の中心までの距離 */
const BACK_ROW_OFFSET = 17;
/**
 * 奥の家並み（と公園の木、店）を始める、タイルの手前の端からの距離。
 * 前のタイルの横道の家並み（タイルの手前の端から 10.8m まで）と重ならないように
 */
const BACK_ROW_FROM = 15;
/** 横道沿いの電柱の間隔 */
const STREET_POLE_STEP = 25;

export interface StreetShape {
  /** 横道の幅（m） */
  readonly width: number;
  /** 横道の長さ（m。走る道の端から） */
  readonly length: number;
}

const DEFAULT_STREET: StreetShape = { width: 5, length: 48 };

const QUARTER = Math.PI / 2;

/** 家や店のモデルは正面が −Z。道路（side の反対）へ向ける回転 */
const faceRoad = (side: -1 | 1): number => (side > 0 ? QUARTER : -QUARTER);

/**
 * 住宅街のタイル1枚分の配置を作る（REQ-SETUP-17, REQ-STAGE-08〜10）。
 * kind（004 design「タイルの種類」）ごとに決まった並びにする。すべて道幅の外側に置く（路面標示を除く）。
 * 横道はタイルの奥の端（手前の端から tileLength − 0.5 − width 〜 tileLength − 0.5 m）を横切る。
 */
export function buildTileLayout(
  tileLength: number,
  roadWidth: number,
  kind: TileKind = DEFAULT_TILE,
  street: StreetShape = DEFAULT_STREET,
): Placement[] {
  return [
    ...buildSideLayout(tileLength, roadWidth, -1, kind.left, street),
    ...buildSideLayout(tileLength, roadWidth, 1, kind.right, street),
  ];
}

/** タイルの片側（side：左 −1、右 +1）の配置。buildTileLayout は左右をつないだもの */
export function buildSideLayout(
  tileLength: number,
  roadWidth: number,
  side: -1 | 1,
  k: SideKind,
  street: StreetShape = DEFAULT_STREET,
): Placement[] {
  const half = roadWidth / 2;
  const out: Placement[] = [];
  const streetEnd = tileLength - 0.5;
  const streetStart = streetEnd - street.width;
  // 走る道沿いで、区画が使える長さ（横道があればその手前まで、なければタイルの端まで）
  const near = k.street ? streetStart - 1 : tileLength;
  // 道から離れた所（横道の家並みと重ならない範囲。横道の家並みは横道の手前 11.3m まで）
  const far = k.street ? streetStart - 11.5 : tileLength - 0.5;
  addLot(out, side, k, half, near, far);

  // 電柱（30m 間隔）と、次の電柱までの電線。路肩に立てる
  const poleX = side * (half + 0.25);
  for (let z = -10; z > -tileLength; z -= 30) {
    out.push({ id: 'obs.utility-pole', x: poleX, z });
    out.push({ id: 'env.wires', x: poleX, z: z - 15, length: 30 });
  }

  if (k.street) addStreet(out, side, half, streetStart, streetEnd, street);
  return out;
}

/** 走る道沿いの区画（塀・生け垣と、家並み・駐車場・公園・商店） */
function addLot(
  out: Placement[],
  side: -1 | 1,
  k: SideKind,
  half: number,
  near: number,
  far: number,
): void {
  const wallX = side * (half + WALL_OFFSET);
  if (k.lot === 'houses') {
    // 塀と生け垣。道との間は雪の路肩
    const wallLen = near * 0.55;
    const hedgeLen = near - wallLen;
    const first: AssetId = side < 0 ? 'env.block-wall' : 'env.hedge';
    const second: AssetId = side < 0 ? 'env.hedge' : 'env.block-wall';
    out.push({ id: first, x: wallX, z: -wallLen / 2, length: wallLen });
    out.push({ id: second, x: wallX, z: -(wallLen + hedgeLen / 2), length: hedgeLen });
    // 家並み（塀の外側、正面を道路へ向ける）。apartment の枠だけアパート
    for (let i = 0; 6 + i * HOUSE_STEP + 4.5 <= near; i++) {
      const s = 6 + i * HOUSE_STEP;
      if (i === k.apartment && s + 6.2 <= near) {
        out.push({
          id: 'env.apartment',
          x: side * (half + HOUSE_OFFSET + 4.2),
          z: -s,
          rotationY: faceRoad(side),
        });
        continue;
      }
      const tint = HOUSE_TINTS[(i + (side > 0 ? 2 : 0)) % HOUSE_TINTS.length];
      out.push({
        id: 'env.house',
        x: side * (half + MAIN_HOUSE_X),
        z: -s,
        rotationY: faceRoad(side),
        ...(tint === undefined ? {} : { tint }),
      });
    }
    // 奥の家並み（区画が空いて見えないように）
    addBackRow(out, side, half + BACK_ROW_OFFSET, far, side > 0 ? 3 : 0);
    // 自販機（路肩に、道路を向けて置く）
    if (k.vending >= 0 && k.vending + 1 <= near) {
      out.push({
        id: 'obs.vending-machine',
        x: side * (half + 0.45),
        z: -k.vending,
        rotationY: faceRoad(side),
      });
    }
    return;
  }

  if (k.lot === 'shops') {
    // 商店（REQ-STAGE-11）：手前にコンビニ（前に駐車できる空き地）、その先に昔ながらの店を並べる。塀はなし
    out.push({
      id: 'env.convenience-store',
      x: side * (half + 7.8),
      z: -9,
      rotationY: faceRoad(side),
    });
    out.push({
      id: 'obs.vending-machine',
      x: side * (half + 0.45),
      z: -15,
      rotationY: faceRoad(side),
    });
    for (let s = 19; s + 3.4 <= near; s += 7.2) {
      out.push({
        id: 'env.shop-retro',
        x: side * (half + HOUSE_OFFSET + 4.4),
        z: -s,
        rotationY: faceRoad(side),
      });
    }
    addBackRow(out, side, half + BACK_ROW_OFFSET, far, side > 0 ? 1 : 4);
    return;
  }

  if (k.lot === 'parking') {
    // 月極駐車場：入口が開いていて、車を道に直角に並べる。奥に家並み
    let i = 0;
    for (let s = 4; s + 1 <= near - 1; s += 2.8, i++) {
      const id: AssetId = i % 3 === 1 ? 'obs.kei-truck' : 'obs.car';
      out.push({ id, x: side * (half + 4.2), z: -s, rotationY: QUARTER });
    }
    addBackRow(out, side, half + 14, far, 1);
    return;
  }

  // 小さな公園：生け垣で囲み、中に木
  out.push({ id: 'env.hedge', x: wallX, z: -near / 2, length: near });
  let row = 0;
  for (let s = BACK_ROW_FROM - 2; s + 1.5 <= far; s += 7, row++) {
    for (const [c, dx] of [4, 9, 14].entries()) {
      if ((row + c) % 2 === 1) continue;
      out.push({ id: 'env.tree', x: side * (half + dx), z: -s });
    }
  }
}

/**
 * 道から離れた所の家並み（道の端から x の距離に、家の中心を置く）。
 * 前のタイルの横道の家並みと重ならないよう、BACK_ROW_FROM から並べる
 */
function addBackRow(
  out: Placement[],
  side: -1 | 1,
  x: number,
  far: number,
  tintFrom: number,
): void {
  for (let j = 0; BACK_ROW_FROM + j * HOUSE_STEP + 4.1 <= far; j++) {
    const tint = HOUSE_TINTS[(j + tintFrom) % HOUSE_TINTS.length];
    out.push({
      id: 'env.house',
      x: side * x,
      z: -(BACK_ROW_FROM + j * HOUSE_STEP),
      rotationY: faceRoad(side),
      ...(tint === undefined ? {} : { tint }),
    });
  }
}

/** 横道（両側の塀と家並み、電柱と電線、角のカーブミラー、「止まれ」） */
function addStreet(
  out: Placement[],
  side: -1 | 1,
  half: number,
  streetStart: number,
  streetEnd: number,
  street: StreetShape,
): void {
  const len = street.length - WALL_OFFSET;
  const wallX = side * (half + WALL_OFFSET + len / 2);
  // 横道の手前側と奥側の塀（横道に沿って 90 度回す）
  out.push({
    id: 'env.block-wall',
    x: wallX,
    z: -(streetStart - WALL_OFFSET),
    rotationY: QUARTER,
    length: len,
  });
  out.push({
    id: 'env.block-wall',
    x: wallX,
    z: -(streetEnd + WALL_OFFSET),
    rotationY: QUARTER,
    length: len,
  });
  // 横道を向いた家並み（手前側は正面を奥へ、奥側は正面を手前へ向ける）
  let i = 0;
  for (let d = STREET_HOUSE_FROM; d + 4.1 <= street.length; d += STREET_HOUSE_STEP, i++) {
    const tint = HOUSE_TINTS[(i + (side > 0 ? 3 : 1)) % HOUSE_TINTS.length];
    const t = tint === undefined ? {} : { tint };
    out.push({
      id: 'env.house',
      x: side * (half + d),
      z: -(streetStart - STREET_HOUSE_BACK),
      ...t,
    });
    out.push({
      id: 'env.house',
      x: side * (half + d),
      z: -(streetEnd + STREET_HOUSE_BACK),
      rotationY: Math.PI,
      ...t,
    });
  }
  // 横道の奥側の端に、電柱と電線
  for (let d = 6; d < street.length; d += STREET_POLE_STEP) {
    out.push({ id: 'obs.utility-pole', x: side * (half + d), z: -(streetEnd + 0.4) });
    if (d + STREET_POLE_STEP < street.length) {
      out.push({
        id: 'env.wires',
        x: side * (half + d + STREET_POLE_STEP / 2),
        z: -(streetEnd + 0.4),
        rotationY: QUARTER,
        length: STREET_POLE_STEP,
      });
    }
  }
  // 交差点の角のカーブミラーと、横道の「止まれ」（横道から走る道へ向く）
  out.push({ id: 'env.curve-mirror', x: side * (half + 0.45), z: -(streetStart - 0.6) });
  out.push({
    id: 'env.road-mark-stop',
    x: side * (half + 2.2),
    y: 0.04,
    z: -(streetStart + street.width / 2),
    rotationY: side > 0 ? QUARTER : -QUARTER,
  });
}
