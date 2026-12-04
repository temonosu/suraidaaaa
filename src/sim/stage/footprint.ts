import { ASSETS, type AssetId } from '../../config/assets.ts';

/** 上から見た当たり判定の矩形と高さ（004 / 005 design） */
export interface Footprint {
  readonly halfW: number;
  readonly halfD: number;
  readonly height: number;
}

const ZERO: Footprint = { halfW: 0, halfD: 0, height: 0 };

/** 当たり判定（assets.md の値）から、上から見た矩形を求める。円柱と球は外接する正方形として扱う */
export function footprint(asset: AssetId, rotY: 0 | 1 = 0): Footprint {
  const c = ASSETS[asset].collider;
  if (!c) return ZERO;
  let fp: Footprint;
  switch (c.kind) {
    case 'box':
    case 'trigger':
      fp = { halfW: c.size[0] / 2, halfD: c.size[2] / 2, height: c.size[1] };
      break;
    case 'cylinder':
      fp = { halfW: c.radius, halfD: c.radius, height: c.height };
      break;
    case 'sphere':
      fp = { halfW: c.radius, halfD: c.radius, height: c.radius * 2 };
      break;
    case 'gate':
      fp = { halfW: c.width / 2, halfD: 0.25, height: c.height };
      break;
  }
  return rotY === 1 ? { halfW: fp.halfD, halfD: fp.halfW, height: fp.height } : fp;
}
