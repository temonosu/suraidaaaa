---
id: 002-sled-control
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 002 ソリ操作 — 設計

## 概要
入力層（`src/input/`）が Pointer Events を **画面幅で正規化したステア量** と **フリック** に変換し、固定ステップごとに `InputFrame` として sim に渡す。
sim（`src/sim/sled/`）は `SledState` を純粋関数 `stepSled` で進める。描画は sim の状態を読むだけ。

```
Pointer Events ──▶ SwipeInput（input）──▶ InputFrame ──▶ stepSled（sim）──▶ SledState ──▶ 描画
                    ドラッグ量の蓄積             1ステップ分          前進・横移動・ダッシュ
                    フリック判定
```

## 対応する要件
| REQ | 設計上の対応箇所 |
|---|---|
| REQ-SLED-01, 02 | `sim/sled/sledPhysics.ts` の `stepForward` |
| REQ-SLED-03 | `sim/sled/sledPhysics.ts` の `applyCrash` |
| REQ-SLED-04, 05, 09 | `input/SwipeInput.ts`（正規化）、`stepSled` の `targetX` 更新 |
| REQ-SLED-06 | `stepLateral`（目標への追従と速度上限） |
| REQ-SLED-07 | `clampTarget`、`stepLateral` の最終クランプ |
| REQ-SLED-08 | 指を離しても `targetX` を変えない |
| REQ-SLED-10, 12 | `input/flick.ts` の `detectFlick` |
| REQ-SLED-11, 13 | `stepSled` のダッシュ処理 |
| REQ-SLED-14, 15, 17 | `SwipeInput`（最初のポインタだけ追跡、マウスも同じ、cancel は離したものとして扱う） |
| REQ-SLED-16 | `SwipeInput.setEnabled(false)` と、プレイ中以外は `stepSled` を呼ばない |
| REQ-SLED-18 | 固定ステップ（001 の `startLoop`）、`stepSled` は純粋関数 |
| REQ-SLED-19 | `render/` のソリ描画（ロールとヨー）。003 のカメラと同じ所で実装 |
| NFR-SLED-01 | 入力はイベント発生時に蓄積し、直後のステップで `drain()` する |

## モジュール構成
| ファイル | 層 | 責務 |
|---|---|---|
| `src/sim/sled/sledState.ts` | sim | `SledState` の型と初期値 |
| `src/sim/sled/sledPhysics.ts` | sim | `stepSled`、`applyCrash`、`clampTarget` |
| `src/sim/types.ts` | sim | `InputFrame` など sim 全体で使う型 |
| `src/input/flick.ts` | input | 速度サンプルからフリックを判定する純粋関数 |
| `src/input/SwipeInput.ts` | input | Pointer Events を `InputFrame` に変換する |
| `src/config/tuning.ts` | config | `sled` セクションを追加 |

## インターフェース
```ts
// sim/types.ts
export interface InputFrame {
  /** このステップまでに指が横に動いた量。画面幅を 1 とした割合（右が正） */
  readonly steer: number;
  /** 指を離した瞬間のフリック。-1 左 / 0 なし / 1 右 */
  readonly flick: -1 | 0 | 1;
}
export const NO_INPUT: InputFrame = { steer: 0, flick: 0 };

// sim/sled/sledState.ts
export interface SledState {
  distance: number;   // 進んだ距離（m）。ワールド座標 z = -distance
  speed: number;      // 前進速度（m/s）
  x: number;          // 横位置（m）
  targetX: number;    // 目標横位置（m）
  vx: number;         // 横速度（m/s）。描画の傾きに使う
  dashTime: number;   // 横ダッシュの残り時間（s）。0 なら非ダッシュ
  dashDir: -1 | 0 | 1;
}
export function createSledState(tuning: SledTuning): SledState;

// sim/sled/sledPhysics.ts
export interface SledParams {
  readonly cruiseSpeed: number;   // 巡航最高速度（ステージの区間で変わる。004）
}
export function stepSled(s: SledState, input: InputFrame, dt: number, t: SledTuning, p: SledParams): void;
export function applyCrash(s: SledState, t: SledTuning): void;
export function lateralLimit(t: SledTuning): number;     // roadHalfWidth - sledHalfWidth

// input/flick.ts
export interface MoveSample { readonly t: number; readonly x: number } // ms, 画面幅を 1 とした割合
export function detectFlick(samples: readonly MoveSample[], releaseT: number, t: FlickTuning): -1 | 0 | 1;

// input/SwipeInput.ts
export class SwipeInput {
  constructor(target: HTMLElement, tuning: FlickTuning);
  setEnabled(enabled: boolean): void;  // false の間は入力を捨てる（REQ-SLED-16）
  drain(): InputFrame;                 // 溜まった入力を取り出してリセット
  onSwipe(listener: (dir: -1 | 1) => void): void; // 画面遷移用（007）。有効・無効に関係なく通知する
  dispose(): void;
}
```
`SledState` はステップ内で書き換える（毎ステップのオブジェクト生成を避けるため）。描画の補間用に、ループ側で前ステップの値をコピーしておく。

## アルゴリズム

### 前進（REQ-SLED-01, 02）
```
speed += (cruiseSpeed - speed) * (1 - exp(-dt / accelTau))   // 巡航速度へ指数的に近づく
distance += speed * dt
```
- 速度が巡航速度を超えている場合（ブースト終了直後など。006）も同じ式で巡航速度へ戻る。
- 開始速度は `sled.startSpeed`。

### 衝突時の減速（REQ-SLED-03）
`speed = max(speed * crashSpeedFactor, minSpeed)`。横の状態（`x`、`targetX`、`vx`、ダッシュ）は変更しない。

### ステアリング（REQ-SLED-04〜09）
```
targetX = clamp(targetX + input.steer * steerGain, -limit, +limit)   // 端を超えた分は捨てる（蓄積しない）
```
- `steerGain`（m / 画面幅）は「画面幅いっぱいに指を動かすと何 m 動くか」。画面幅で正規化しているので、端末の大きさによらない（REQ-SLED-05）。
- 縦の移動は `SwipeInput` が捨てる（REQ-SLED-09）。
- 道の分岐（011 REQ-COURSE-12。2026-12-04 追加）：`±limit` の代わりに範囲 `LateralBounds {lo, hi}` を使う（`roadBounds`、`forkBounds`）。分離帯があれば、いる側の道の内側だけ。範囲と、道と一緒に動くことは [011 design「道の分岐と合流」](../011-course-shape/design.md) を参照。

### 横移動の追従（REQ-SLED-06）
```
maxV  = dashTime > 0 ? dashMaxLateralSpeed : maxLateralSpeed
vDes  = clamp((targetX - x) / followTime, -maxV, +maxV)
vx   += clamp(vDes - vx, -lateralAccel*dt, +lateralAccel*dt)   // 横の加速度にも上限（急な反転でガクッとしない）
x     = clamp(x + vx*dt, -limit, +limit)
端で止まったら vx = 0
目標まで 5mm 未満、かつ横速度 0.5m/s 未満なら x = targetX、vx = 0（数値誤差の尾を残さない。調整値ではなく定数）
```

### フリックと横ダッシュ（REQ-SLED-10〜13）
- 判定（`detectFlick`）：指を離した時刻から `flickWindowMs` 以内の移動サンプルで横速度（画面幅/秒）を求め、`flickMinSpeed` 以上ならその向きのフリック。
- 発動（`stepSled`）：`targetX = clamp(targetX + dir * dashDistance)`、`dashTime = dashDuration`、`dashDir = dir`。
- ダッシュ中に逆向きのフリック → 上の処理をそのまま行う（目標が逆側へ移り、ダッシュ時間もリセットされる＝打ち切りと再開）。
- ダッシュ中のドラッグはそのまま `targetX` に加算する。

### 入力層（REQ-SLED-14〜17、NFR-SLED-01）
- `pointerdown`：追跡中のポインタがなければ、その `pointerId` を追跡し、`setPointerCapture` する。2本目以降は無視する。
- `pointermove`：追跡中のポインタだけ処理する。`(clientX - lastX) / 画面幅` を `steer` に加算し、サンプルを記録する（直近 `flickWindowMs` 分だけ保持）。
- `pointerup`：`detectFlick` でフリックを判定し、結果を保持。追跡を解除。
- `pointercancel`、`lostpointercapture`、ページの非表示：追跡を解除し、フリックは判定しない。
- 画面幅は `target.clientWidth`（PC の縦長表示でもゲーム領域の幅になる）。
- 無効のとき（プレイ中以外）は、蓄積を捨てる。ただし `onSwipe` の通知だけは行う（タイトル画面の「スワイプでスタート」用）。
- スワイプ通知の条件：離した時点で、押してからの横移動の合計が `swipeMinDistance`（画面幅比）以上。

## 調整値（tuning）
`src/config/tuning.ts` の `sled` と `input` セクション。

| キー | 初期値 | 単位 | 範囲 | 説明 |
|---|---|---|---|---|
| `sled.startSpeed` | 20 | m/s | 5–40 | 開始速度（時速 72km） |
| `sled.cruiseSpeed` | 45 | m/s | 20–80 | 既定の巡航最高速度（時速 162km）。ステージの区間で上書きされる |
| `sled.accelTau` | 6 | s | 1–20 | 巡航速度に近づく速さ（時定数） |
| `sled.crashSpeedFactor` | 0.55 | 倍 | 0.1–0.9 | 衝突時に速度に掛ける値 |
| `sled.minSpeed` | 12 | m/s | 0–30 | 衝突しても下回らない速度 |
| `sled.roadHalfWidth` | 3.5 | m | 2–6 | 道幅の半分（道幅 7m）。002 Q4 の決定 |
| `sled.halfWidth` | 0.4 | m | — | ソリの半幅（assets.md の当たり判定 0.8m の半分） |
| `sled.steerGain` | 9 | m/画面幅 | 3–20 | 画面幅いっぱいの移動で動く距離 |
| `sled.followTime` | 0.08 | s | 0.02–0.3 | 目標位置への追従の速さ |
| `sled.maxLateralSpeed` | 16 | m/s | 5–40 | 横速度の上限 |
| `sled.lateralAccel` | 160 | m/s² | 30–400 | 横加速度の上限 |
| `sled.dashDistance` | 2.6 | m | 1–6 | 横ダッシュの移動距離 |
| `sled.dashDuration` | 0.18 | s | 0.05–0.5 | 横ダッシュの時間 |
| `sled.dashMaxLateralSpeed` | 30 | m/s | 10–60 | ダッシュ中の横速度の上限 |
| `input.flickWindowMs` | 80 | ms | 30–200 | フリック判定に使う、離す直前の時間 |
| `input.flickMinSpeed` | 2.2 | 画面幅/s | 0.5–6 | フリックとみなす横速度 |
| `input.swipeMinDistance` | 0.08 | 画面幅 | 0.02–0.3 | 画面遷移用のスワイプとみなす移動量 |

道幅 7m（002 Q4）：住宅街としては広めだが、乗用車（1.7m）を2台並べても、すり抜ける隙間が残る幅にした。縦画面でもカメラの横追従（003）で端まで見える。

## 描画（REQ-SLED-19）
- ソリの見た目に、`roll = -vx * rollPerSpeed`（最大 `maxRoll`）、`yaw = -vx * yawPerSpeed` を掛ける。当たり判定には使わない。
- 調整値は 003 の `camera` セクションと並べて `sledView` セクションに置く（`rollPerSpeed` 0.025 rad/(m/s)、`maxRoll` 0.35 rad、`yawPerSpeed` 0.012 rad/(m/s)）。

## テスト方針
| REQ | 種類 | テスト内容 |
|---|---|---|
| REQ-SLED-01, 02 | unit | 一定時間で distance が増える／速度が巡航速度に近づき、超えない |
| REQ-SLED-03 | unit | 衝突で速度が下がり、その後再び加速する。横の状態は変わらない |
| REQ-SLED-04, 05 | unit | steer に比例して targetX が動く。画面幅が違っても同じ割合なら同じ移動（正規化は SwipeInput 側で、DOM を偽装してテスト） |
| REQ-SLED-06 | unit | 1ステップで目標に瞬間移動しない／横速度が上限を超えない |
| REQ-SLED-07 | unit | 端で止まる／端を超えて押し続けても、逆向きの入力ですぐ戻る |
| REQ-SLED-08 | unit | 入力がなければ targetX は変わらない |
| REQ-SLED-09 | unit | 縦の移動は steer に入らない（SwipeInput） |
| REQ-SLED-10, 12 | unit | 速い動きはフリック、遅い動きはフリックでない |
| REQ-SLED-11, 13 | unit | フリックでダッシュ距離だけ移動／ダッシュ中の逆フリックで反転 |
| REQ-SLED-14, 15, 17 | unit | 2本目の指を無視／マウスも同じ／cancel でフリックなし（偽の PointerEvent でテスト） |
| REQ-SLED-16 | unit | 無効の間の入力は捨てる |
| REQ-SLED-18 | unit | 同じ入力列を2回流すと完全に同じ状態になる |
| REQ-SLED-19 | manual | 実機で傾きが自然に見える |
| NFR-SLED-01 | unit | 入力イベントのあと、最初の drain で反映される |
| NFR-SLED-02 | manual | 実機での操作感 |

SwipeInput のテストは、Vitest の node 環境で `EventTarget` を使った偽の要素に、`PointerEvent` 相当のイベントを送って行う。

## 却下した案
| 案 | 却下した理由 |
|---|---|
| ばね・ダンパー（2次系）で追従 | パラメータが直感的でない。指への追従感は「目標への時定数＋速度上限」で十分出る |
| フリックをドラッグ中にも判定 | 速いドラッグと区別できない（002 Q2） |
| 横位置を画面上の指の位置に合わせる（絶対指定） | 指で画面が隠れる（002 Q1） |
