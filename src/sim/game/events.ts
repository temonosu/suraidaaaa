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
  | { readonly type: 'nearMiss'; readonly entityId: number; readonly points: number }
  | { readonly type: 'boost' }
  | { readonly type: 'boostEnd' }
  | { readonly type: 'jump'; readonly entityId: number }
  | { readonly type: 'land' }
  | { readonly type: 'trick'; readonly turns: number; readonly points: number }
  | { readonly type: 'boostPad'; readonly entityId: number }
  | { readonly type: 'goal'; readonly time: number };

export type GameEventType = GameEvent['type'];
