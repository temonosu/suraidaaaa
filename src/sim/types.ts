/** 入力層が固定ステップごとに sim へ渡す入力（002 design） */
export interface InputFrame {
  /** このステップまでに指が横に動いた量。画面幅を 1 とした割合（右が正） */
  readonly steer: number;
  /** 指を離した瞬間のフリック。-1 左 / 0 なし / 1 右 */
  readonly flick: -1 | 0 | 1;
  /** このステップまでに、指を速く動かした向き（急旋回。REQ-SLED-20）。省略時は 0 */
  readonly sharp?: -1 | 0 | 1;
}

export const NO_INPUT: InputFrame = { steer: 0, flick: 0, sharp: 0 };

export type Dir = -1 | 0 | 1;
