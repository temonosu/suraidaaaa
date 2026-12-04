/**
 * 仮アセットの見た目（REQ-SETUP-15）。
 * 正は specs/steering/assets.md の「仮の形」「色」。値を変えるときは先に assets.md を直す。
 * 原点は底面の中心、前方は −Z、単位は m。
 */
import type { AssetId, Size3 } from '../../config/assets.ts';

export type PartShape =
  | { readonly kind: 'box'; readonly size: Size3 }
  | {
      readonly kind: 'cylinder';
      readonly radius: number;
      /** 軸方向の長さ */
      readonly height: number;
      /** 軸の向き。省略時は y（縦） */
      readonly axis?: 'x' | 'y' | 'z';
    }
  | { readonly kind: 'cone'; readonly radius: number; readonly height: number }
  /** length は両端の半球を含む全長 */
  | { readonly kind: 'capsule'; readonly radius: number; readonly length: number }
  | { readonly kind: 'sphere'; readonly radius: number }
  /** 地面に水平な板（XZ 平面）。厚みなし */
  | { readonly kind: 'plane'; readonly width: number; readonly depth: number }
  /** くさび形。手前（+Z）が低く、奥（−Z）が高い */
  | { readonly kind: 'wedge'; readonly size: Size3 }
  /** 三角屋根。断面は XY 平面の三角形で、Z 方向に伸びる */
  | { readonly kind: 'prism'; readonly size: Size3 };

export interface PartSpec {
  readonly shape: PartShape;
  /** 0xRRGGBB */
  readonly color: number;
  /** 発光させる（取得物など） */
  readonly emissive?: boolean;
  /** パーツの底面中心の位置（アセットの原点から）。省略時は [0, 0, 0] */
  readonly position?: Size3;
  /** オイラー角（rad, XYZ 順） */
  readonly rotation?: Size3;
}

/** よく使う色 */
const C = {
  red: 0xd8423a,
  navy: 0x2b3a67,
  silver: 0xb8c0c8,
  white: 0xf2f2f2,
  orange: 0xe8862a,
  glass: 0x3a4a5c,
  dark: 0x333840,
  yellow: 0xf2c12e,
  yellowGreen: 0x9bc53d,
  gold: 0xffd23f,
  cyan: 0x3fd8ff,
  rampWhite: 0xe6eef8,
  rampBlue: 0x3a7bd5,
  roadGray: 0xd5d9df,
  markWhite: 0xffffff,
  wallGray: 0x9a9a96,
  beige: 0xe8dcc0,
  roofNavy: 0x34495e,
  paleYellow: 0xf3e7a8,
  roofGray: 0x7d8288,
  hedgeGreen: 0x5f7d4a,
  trunkBrown: 0x6b4f3a,
  black: 0x1a1a1a,
  snow: 0xf4f6fa,
} as const;

const box = (w: number, h: number, d: number): PartShape => ({ kind: 'box', size: [w, h, d] });

export const PLACEHOLDER_SPECS: Readonly<Record<AssetId, readonly PartSpec[]>> = {
  // ===== プレイヤー =====
  'player.sled': [
    { shape: box(0.8, 0.4, 1.8), color: C.red },
    // 前方に反った板
    {
      shape: box(0.8, 0.08, 0.5),
      color: C.red,
      position: [0, 0.3, -1.0],
      rotation: [Math.PI / 5, 0, 0],
    },
  ],
  'player.rider': [{ shape: { kind: 'capsule', radius: 0.25, length: 1.0 }, color: C.navy }],
  'player.jet': [
    {
      shape: { kind: 'cylinder', radius: 0.2, height: 0.8, axis: 'z' },
      color: C.silver,
      position: [-0.25, 0, 0],
    },
    {
      shape: { kind: 'cylinder', radius: 0.2, height: 0.8, axis: 'z' },
      color: C.silver,
      position: [0.25, 0, 0],
    },
  ],

  // ===== 障害物 =====
  'obs.kei-truck': [
    // 運転席（前方 1.5m）。帯とのちらつき（Z ファイティング）を避けるため、帯よりわずかに小さくする
    { shape: box(1.48, 1.8, 1.47), color: C.white, position: [0, 0, -0.955] },
    // 荷台（後方 1.9m、低い）
    { shape: box(1.5, 0.9, 1.9), color: C.white, position: [0, 0, 0.75] },
    // 赤の帯
    { shape: box(1.5, 0.15, 1.5), color: C.red, position: [0, 0.8, -0.95] },
  ],
  'obs.car': [
    { shape: box(1.7, 1.0, 4.4), color: C.orange },
    { shape: box(1.5, 0.5, 2.2), color: C.glass, position: [0, 1.0, 0.2] },
  ],
  'obs.utility-pole': [{ shape: { kind: 'cylinder', radius: 0.17, height: 10 }, color: C.orange }],
  'obs.vending-machine': [{ shape: box(1.0, 1.8, 0.8), color: C.red }],
  'obs.traffic-cone': [{ shape: { kind: 'cone', radius: 0.2, height: 0.7 }, color: C.orange }],
  'obs.construction-sign': [
    { shape: box(1.2, 1.0, 0.1), color: C.yellow, position: [0, 0.4, 0] },
    { shape: box(0.08, 0.4, 0.4), color: C.dark, position: [-0.5, 0, 0] },
    { shape: box(0.08, 0.4, 0.4), color: C.dark, position: [0.5, 0, 0] },
  ],
  'obs.trash-station': [{ shape: box(1.2, 1.0, 1.0), color: C.yellowGreen }],
  'obs.bicycle': [
    {
      shape: { kind: 'cylinder', radius: 0.35, height: 0.06, axis: 'x' },
      color: C.yellow,
      position: [0, 0, -0.5],
    },
    {
      shape: { kind: 'cylinder', radius: 0.35, height: 0.06, axis: 'x' },
      color: C.yellow,
      position: [0, 0, 0.5],
    },
    { shape: box(0.08, 0.3, 1.0), color: C.yellow, position: [0, 0.4, 0] },
    // ハンドル
    { shape: box(0.6, 0.05, 0.05), color: C.yellow, position: [0, 0.95, -0.45] },
  ],

  // ===== 取得物 =====
  'pickup.coin': [
    {
      shape: { kind: 'cylinder', radius: 0.35, height: 0.08, axis: 'z' },
      color: C.gold,
      emissive: true,
    },
  ],
  'pickup.fuel': [{ shape: box(0.4, 0.6, 0.3), color: C.cyan, emissive: true }],

  // ===== ギミック =====
  'gimmick.ramp': [
    { shape: { kind: 'wedge', size: [3.0, 1.2, 4.0] }, color: C.rampWhite },
    // 青の縞（両端の縁）
    { shape: box(0.2, 0.05, 4.0), color: C.rampBlue, position: [-1.4, 0, 0] },
    { shape: box(0.2, 0.05, 4.0), color: C.rampBlue, position: [1.4, 0, 0] },
  ],
  'gimmick.boost-pad': [{ shape: box(2.0, 0.05, 3.0), color: C.cyan, emissive: true }],
  'gimmick.goal-gate': [
    { shape: box(0.5, 5.0, 0.5), color: C.red, position: [-4.0, 0, 0] },
    { shape: box(0.5, 5.0, 0.5), color: C.red, position: [4.0, 0, 0] },
    { shape: box(8.5, 0.4, 0.5), color: C.white, position: [0, 5.0, 0] },
  ],

  // ===== 背景 =====
  'env.road': [{ shape: { kind: 'plane', width: 1, depth: 1 }, color: C.roadGray }],
  'env.road-mark-stop': [
    // 停止線
    { shape: { kind: 'plane', width: 2.5, depth: 0.3 }, color: C.markWhite, position: [0, 0, 0] },
    // 「止まれ」の文字の代わりの帯
    {
      shape: { kind: 'plane', width: 1.2, depth: 1.6 },
      color: C.markWhite,
      position: [0, 0, 1.4],
    },
  ],
  'env.block-wall': [{ shape: box(0.15, 1.5, 1), color: C.wallGray }],
  'env.house': [
    { shape: box(7, 6, 8), color: C.beige },
    { shape: { kind: 'prism', size: [7.6, 2.0, 8.6] }, color: C.roofNavy, position: [0, 6, 0] },
  ],
  'env.apartment': [
    { shape: box(12, 7, 8), color: C.paleYellow },
    { shape: box(12.4, 0.3, 8.4), color: C.roofGray, position: [0, 7, 0] },
  ],
  'env.hedge': [{ shape: box(0.6, 1.2, 1), color: C.hedgeGreen }],
  'env.curve-mirror': [
    { shape: { kind: 'cylinder', radius: 0.04, height: 2.6 }, color: C.orange },
    {
      shape: { kind: 'cylinder', radius: 0.4, height: 0.05, axis: 'z' },
      color: C.silver,
      position: [0, 2.4, 0],
    },
  ],
  'env.wires': [
    { shape: box(0.03, 0.03, 1), color: C.black, position: [-0.3, 8.5, 0] },
    { shape: box(0.03, 0.03, 1), color: C.black, position: [0, 8.7, 0] },
    { shape: box(0.03, 0.03, 1), color: C.black, position: [0.3, 8.9, 0] },
  ],
  'env.snow-ground': [{ shape: { kind: 'plane', width: 1, depth: 1 }, color: C.snow }],
  // 一軒家の種類と店（REQ-STAGE-11）。仮の形は箱と屋根。正面は −Z
  'env.house-warm': [
    { shape: box(7.7, 6, 9.4), color: C.beige },
    { shape: { kind: 'prism', size: [7.9, 1.8, 9.6] }, color: C.roofGray, position: [0, 6, 0] },
  ],
  'env.house-modern': [{ shape: box(7.3, 7.2, 9.5), color: C.wallGray }],
  'env.house-japanese': [
    { shape: box(8.2, 5.6, 8.9), color: C.trunkBrown },
    { shape: { kind: 'prism', size: [8.4, 1.8, 9.1] }, color: C.roofGray, position: [0, 5.6, 0] },
  ],
  'env.house-compact': [{ shape: box(4.5, 9.2, 8.7), color: C.wallGray }],
  'env.convenience-store': [{ shape: box(9.2, 3.8, 7.9), color: C.snow }],
  'env.shop-retro': [{ shape: box(6.8, 6.6, 8.5), color: C.trunkBrown }],
  'env.tree': [
    { shape: { kind: 'cylinder', radius: 0.15, height: 1.2 }, color: C.trunkBrown },
    {
      shape: { kind: 'cone', radius: 1.4, height: 3.6 },
      color: C.hedgeGreen,
      position: [0, 1.2, 0],
    },
  ],
};

/** 未定義の ID に使う、目立つ色の箱 */
export const FALLBACK_SPEC: readonly PartSpec[] = [{ shape: box(1, 1, 1), color: 0xff00ff }];
