import { sunDirection } from '../scene/look.ts';

/** 影の長さの上限（m） */
export const MAX_SHADOW_LENGTH = 4;

export interface SunShadow {
  /** 影の伸びる向き（太陽と逆の水平の単位ベクトル。ワールド） */
  readonly dx: number;
  readonly dz: number;
  /** 影の長さ（m） */
  readonly length: number;
}

/**
 * 高さ height の物の、太陽による影の向きと長さ（012 REQ-SNOW-11。純粋）。
 * elevation・azimuth は look.ts の sunDirection と同じ（度）
 */
export function sunShadow(elevation: number, azimuth: number, height: number): SunShadow {
  const d = sunDirection(elevation, azimuth);
  const flat = Math.hypot(d.x, d.z);
  if (flat < 1e-6) return { dx: 0, dz: 1, length: 0 };
  const length = Math.min(MAX_SHADOW_LENGTH, height * (flat / Math.max(d.y, 1e-6)));
  return { dx: -d.x / flat, dz: -d.z / flat, length };
}
