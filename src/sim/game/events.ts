/** sim が出すイベント（005 / 006 / 007 design）。描画・UI 側が読んで演出に使う */
export type GameEvent =
  | { readonly type: 'crash'; readonly entityId: number; readonly speedBefore: number }
  | {
      readonly type: 'pickup';
      readonly entityId: number;
      readonly kind: 'coin' | 'fuel';
      readonly points: number;
    }
  | {
      readonly type: 'smash';
      readonly entityId: number;
      readonly speedBefore: number;
      readonly points: number;
    }
  | {
      readonly type: 'nearMiss';
      readonly entityId: number;
      readonly points: number;
      /** 敵 NPC など entityId < 0 のときの、相手がいる側（-1: 左, +1: 右） */
      readonly side?: -1 | 1;
    }
  | { readonly type: 'boost' }
  | { readonly type: 'boostEnd' }
  | { readonly type: 'jump'; readonly entityId: number }
  | { readonly type: 'land' }
  /** 坂の頂上で浮いた（REQ-COURSE-09） */
  | { readonly type: 'hop' }
  | { readonly type: 'trick'; readonly turns: number; readonly points: number }
  | { readonly type: 'boostPad'; readonly entityId: number }
  | { readonly type: 'goal'; readonly time: number }
  /** ニアミスの後のひと伸びで、一気に加速した（REQ-FEEL-14） */
  | { readonly type: 'surge' }
  /** 道の端へ押し込んだ（REQ-FEEL-13）。side は端の側、push は端より先への操作の量（m） */
  | { readonly type: 'scrape'; readonly side: -1 | 1; readonly push: number }
  /** 急旋回が始まった、または向きが変わった（002 REQ-SLED-20） */
  | { readonly type: 'sharpTurn'; readonly dir: -1 | 1 }
  /** 敵 NPC と通常接触した（013 REQ-RIVAL-04） */
  | { readonly type: 'rivalBump'; readonly rivalId: number; readonly side: -1 | 1 }
  /** ブースト中に敵 NPC を弾き飛ばした（013 REQ-RIVAL-04） */
  | { readonly type: 'rivalSmash'; readonly rivalId: number; readonly points: number };

export type GameEventType = GameEvent['type'];
