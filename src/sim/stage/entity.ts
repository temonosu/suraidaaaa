import type { AssetId } from '../../config/assets.ts';

export type EntityKind = 'obstacle' | 'coin' | 'fuel' | 'ramp' | 'boostPad' | 'goal';

/** ステージに置かれた物（004 design） */
export interface Entity {
  /** entities 配列の添字と同じ */
  readonly id: number;
  readonly kind: EntityKind;
  readonly asset: AssetId;
  /** 中心の横位置（m） */
  readonly x: number;
  /** 中心の距離（m）。ワールド座標の z = -d */
  readonly d: number;
  /** 1 なら 90 度回転（幅と奥行を入れ替える） */
  readonly rotY: 0 | 1;
  // ↓ sim が書き換える状態（005, 006）
  /** 衝突済み・取得済み・使用済み */
  hit: boolean;
  /** hit になった時刻（s） */
  hitTime: number;
  /** 障害物の直前（回避判定時間以内）で衝突する横幅にいた（REQ-FEEL-01） */
  threatened: boolean;
  /** ニアミス（NICE!）を発火済み（REQ-FEEL-01） */
  nearMissed: boolean;
  /** そのニアミスで加えた得点。あとで同じ障害物に衝突したら取り消す（REQ-FEEL-01） */
  nearMissPoints: number;
  /** そのニアミスで実際に増えたブーストゲージ（取り消し用） */
  nearMissGauge: number;
  /** 横を通過中の最小の隙間（m）。空中で通過したら -1（ニアミスの対象外） */
  minGap: number;
  /** ソリの後方へ抜けた */
  passed: boolean;
}

export function createEntity(
  id: number,
  kind: EntityKind,
  asset: AssetId,
  x: number,
  d: number,
  rotY: 0 | 1 = 0,
): Entity {
  return {
    id,
    kind,
    asset,
    x,
    d,
    rotY,
    hit: false,
    hitTime: 0,
    threatened: false,
    nearMissed: false,
    nearMissPoints: 0,
    nearMissGauge: 0,
    minGap: Infinity,
    passed: false,
  };
}
