---
id: 002-sled-control
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-05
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
| REQ-SLED-06 | `stepLateral`（加速度・減速度・速度の上限で目標へ近づく。ソリの重み） |
| REQ-SLED-07 | `clampTarget`、`stepLateral` の最終クランプ |
| REQ-SLED-08 | 指を離しても `targetX` を変えない |
| REQ-SLED-10, 12 | `input/flick.ts` の `detectFlick` |
| REQ-SLED-11, 13 | `stepSled` のダッシュ処理 |
| REQ-SLED-20 | `SwipeInput`（ドラッグ中の指の速さ → `InputFrame.sharp`）、`applyInput`（急旋回の時間）、`stepLateral`（急旋回の上限）、`GameSim`（`sharpTurn` イベント） |
| REQ-SLED-21 | `stepSled` の急旋回の減速 |
| REQ-SLED-22 | `render/game/sledPose.ts` の `driftTarget`・`stepDrift`、`SledView`、`GameView`（雪しぶき） |
| REQ-SLED-23 | `ModelFactory.createSkinned`（骨格付きの glTF の複製）、`render/game/RiderView.ts`（骨格がなければ仮アセット）、`SledView`（座席に置く） |
| REQ-SLED-24〜27 | `render/game/riderPose.ts`（姿勢の定義、重みの追従、反動のばね、骨の回転の計算。純粋）、`RiderView`、`GameView`（状態とイベントを渡す） |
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
  /** このステップまでに、指を速く動かした向き（急旋回。REQ-SLED-20）。-1 左 / 0 なし / 1 右。省略時は 0 */
  readonly sharp?: -1 | 0 | 1;
}
export const NO_INPUT: InputFrame = { steer: 0, flick: 0, sharp: 0 };

// sim/sled/sledState.ts
export interface SledState {
  distance: number;   // 進んだ距離（m）。ワールド座標 z = -distance
  speed: number;      // 前進速度（m/s）
  x: number;          // 横位置（m）
  targetX: number;    // 目標横位置（m）
  vx: number;         // 横速度（m/s）。描画の傾きに使う
  dashTime: number;   // 急旋回（横ダッシュを含む）の残り時間（s）。0 なら急旋回でない
  dashDir: -1 | 0 | 1; // 急旋回の向き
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
export function fingerVelocity(samples: readonly MoveSample[], now: number, windowMs: number): number; // 画面幅/s
export function detectFlick(samples: readonly MoveSample[], releaseT: number, t: FlickTuning): -1 | 0 | 1;
export function detectSharp(samples: readonly MoveSample[], now: number, t: FlickTuning): -1 | 0 | 1;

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

### 横移動の追従とソリの重み（REQ-SLED-06）
目標へは、加速度・減速度・速度の上限の中で、いちばん早く着いてぴたりと止まる速さで近づく（2026-12-05 に、時定数で追う方式から変更）。
```
sharp = dashTime > 0                                   // 急旋回中（REQ-SLED-20）
maxV  = sharp ? dashMaxLateralSpeed : maxLateralSpeed
acc   = sharp ? sharpAccel : lateralAccel              // 速くするときの上限
brk   = sharp ? sharpBrake : lateralBrake              // 遅くするときの上限
e     = targetX - x
h     = brk * dt / 2
vDes  = sign(e) * min(maxV, sqrt(h² + 2 * brk * |e|) - h)  // この速さなら、1 ステップずつ brk で減速して目標でちょうど止まれる（固定ステップの式）
dv    = vDes - vx
need  = 目標へ向かっているなら vx² / (2|e|)、そうでなければ 0     // 目標で止まるのに要る減速度
stop  = min(max(brk, need), max(sharpBrake, brk))      // 急旋回の後の速さでも行き過ぎないよう、急旋回の上限までは強く止める
lim   = (vx == 0 || sign(dv) == sign(vx) ? acc : stop) * dt   // 速くするか、遅くするか
vx   += clamp(dv, -lim, +lim)
x    += vx * dt
目標を通り過ぎるステップで |vx| ≤ 2 * stop * dt なら x = targetX、vx = 0（着いた）
目標まで 5mm 未満、かつ横速度 0.5m/s 未満なら x = targetX、vx = 0（数値誤差の尾を残さない。調整値ではなく定数）
範囲の端で止まったら vx = 0
```
- 指を止めると、ソリはそこから減速して目標で止まる（遅れて付いてくる分、少し滑ってから止まる）。
- 目標が逆へ動いたときは、減速しきれずに行き過ぎてから戻る（慣性）。目標を飛び越さないための以前のクランプはやめた（着いたときだけ止める）。
- 急旋回や横ダッシュが終わったときに、ふつうの減速度では止まりきれない速さが残っていても、目標へ向かっているなら急旋回の減速度の上限まで強く止める（狙った位置に止まる。REQ-SLED-06）。
- ふつうのドラッグで、端から端（6.2m）まで約 1.1 秒、1.5m（車 1 台分）よけるのに約 0.5 秒。急旋回なら約 0.27 秒。

### 急旋回（REQ-SLED-20〜22）
- 入力（`SwipeInput`）：`pointermove` のたびに、直近 `flickWindowMs` の指の横速度（`fingerVelocity`、画面幅/秒）を求め、`sharpMinSpeed` 以上ならその向きを `sharp` に記録する（`drain` で 0 に戻す）。指を離した瞬間のフリックの判定（`detectFlick`）は今までどおり。
- sim（`applyInput`）：`input.sharp ≠ 0` なら `dashTime = max(dashTime, sharpHold)`、`dashDir = input.sharp`。フリックは今までどおり `dashTime = dashDuration`（横ダッシュも急旋回の上限で動く）。
- 急旋回の減速（`stepSled`）：急旋回中は `speed -= sharpSpeedLoss * min(|vx| / dashMaxLateralSpeed, 1) * dt`（`min(minSpeed, speed)` は下回らない）。
- イベント（`GameSim`）：ステップの前に急旋回でなかった、または向きが変わったとき、`{ type: 'sharpTurn', dir }` を出す。
- 見た目（`render/game/sledPose.ts`）：
  - `driftTarget(vx, sharp)`：急旋回中は `clamp(vx / dashMaxLateralSpeed × 1.6, −1, 1)`、それ以外は 0。
  - `stepDrift`：振り出しの量を、減衰の弱いばね（固有角速度 `driftFreq`、減衰比 `driftDamping`）で目標へ追わせる。弱い減衰なので、急旋回が終わると少しゆり戻す。描画のフレーム時間で進める（sim は変えない）。
  - ソリのヨーに `−drift × driftYaw`、ロールに `−drift × driftRoll` を足す（REQ-SLED-19 の傾きと同じ向き。ヨーは中心まわりなので、前が曲がる向きへ、後ろが外側へ振れる）。
  - 曲がるときの雪煙（012 `CarveSpray`）の量に `1 + 1.5 × |drift|` を掛ける。
- 音（008）：`sharpTurn` で雪を削る音、急旋回中は雪しぶきの音を強める。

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
| `sled.maxLateralSpeed` | 7.5 | m/s | 3–20 | 横速度の上限（ソリの重み。2026-12-05 に 16 から変更） |
| `sled.lateralAccel` | 22 | m/s² | 5–100 | 横に速くするときの加速度の上限（2026-12-05 に 160 から変更。意味も「横加速度の上限」から変えた） |
| `sled.lateralBrake` | 30 | m/s² | 5–100 | 横に遅くするときの減速度の上限（止まるまで少し滑る） |
| `sled.dashDistance` | 2.6 | m | 1–6 | 横ダッシュの移動距離 |
| `sled.dashDuration` | 0.25 | s | 0.05–0.5 | 横ダッシュ（フリック）の急旋回の時間（2026-12-05 に 0.18 から変更） |
| `sled.dashMaxLateralSpeed` | 22 | m/s | 10–60 | 急旋回中の横速度の上限（2026-12-05 に 30 から変更） |
| `sled.sharpAccel` | 80 | m/s² | 20–300 | 急旋回中の横の加速度の上限 |
| `sled.sharpBrake` | 90 | m/s² | 20–300 | 急旋回中の横の減速度の上限 |
| `sled.sharpHold` | 0.15 | s | 0.05–0.5 | 指の速さがしきい値を下回ってから、急旋回を続ける時間 |
| `sled.sharpSpeedLoss` | 10 | m/s² | 0–40 | 急旋回中に、横の速さが上限のときに前進速度を落とす量 |
| `input.flickWindowMs` | 80 | ms | 30–200 | フリック判定に使う、離す直前の時間 |
| `input.flickMinSpeed` | 2.2 | 画面幅/s | 0.5–6 | フリックとみなす横速度 |
| `input.sharpMinSpeed` | 1.8 | 画面幅/s | 0.5–6 | ドラッグ中に急旋回とみなす指の横速度 |
| `input.swipeMinDistance` | 0.08 | 画面幅 | 0.02–0.3 | 画面遷移用のスワイプとみなす移動量 |

道幅 7m（002 Q4）：住宅街としては広めだが、乗用車（1.7m）を2台並べても、すり抜ける隙間が残る幅にした。縦画面でもカメラの横追従（003）で端まで見える。

## 描画（REQ-SLED-19）
- ソリの見た目に、`roll = -vx * rollPerSpeed`（最大 `maxRoll`）、`yaw = -vx * yawPerSpeed` を掛ける。当たり判定には使わない。
- 調整値は 003 の `camera` セクションと並べて `sledView` セクションに置く（`rollPerSpeed` 0.04 rad/(m/s)、`maxRoll` 0.5 rad、`yawPerSpeed` 0.02 rad/(m/s)。2026-12-05 に、横の速さの上限を下げたので 0.025、0.35、0.012 から上げた）。
- 急旋回の振り出し（REQ-SLED-22）：`sledView.driftYaw` 0.75 rad、`driftRoll` 0.2 rad、`driftFreq` 13 rad/s、`driftDamping` 0.45（ゆり戻しの大きさ。小さいほど大きく揺れる）。

## 乗り手（REQ-SLED-23〜28）
`public/assets/models/player.rider.glb` は、トナカイの着ぐるみの子ども（立った高さ 1.0m、T ポーズ、正面 −Z）。骨格は 19 本（`Hips` → `Spine` → `Chest` → `Neck` → `Head`、`Shoulder/UpperArm/LowerArm/Hand.L/R`、`UpperLeg/LowerLeg/Foot.L/R`）。**アニメーションは含まれない**ので、座った姿勢はコードで骨を回して作る（requirements Q6）。

### 読み込み（REQ-SLED-23）
- `ModelFactory.preload` は、glTF に `SkinnedMesh` があれば、元のシーンも残す。`createSkinned(id)` は、それを `SkeletonUtils.clone` で複製して返す（骨格がなければ `null`）。`create(id)` は今までどおり（T ポーズの固い形）。
- `RiderView` は `createSkinned('player.rider')` があればそれを使い、なければ `create('player.rider')`（仮アセットのカプセル）を置いて、上体の傾きだけを体全体の回転で表す。
- 骨のない仮アセットのときは、骨の回転は計算せず、混ぜた姿勢の傾き（roll × 0.6）・曲げ（bend × 0.5）・ひねり（twist × 0.5）を体全体の回転にする。
- 開発ビルドの lil-gui に `rider` フォルダーを置き、調整値をその場で変えられるようにする。
- `SkinnedMesh` は、骨を動かすと元の範囲からはみ出すので、視錐台カリングを切る（`frustumCulled = false`）。
- 座席：ソリの原点から `(0, 0.2, 0.22)` に、乗り手の原点（足元）を置く（ソリの床は高さ 0.19m、背もたれは z = 0.4m）。座った腰の高さは姿勢で決める（`Hips` を下げる）。
- 顔の骨の重み：届いた glb では、後頭部（フードの内側の後ろの面）の頂点が `Head` と `Neck` にまたがって重み付けされている。首に対して頭を大きく上げると、この頂点が首に残されて前へ押し出され、暗い内側の面が顔の目の辺りから突き抜けて、黒い目玉がずれたように見える（2026-12-06 オーナーの指摘「人物の目玉がズレてない？」。タイトルの四つん這いで頭を上げたときに目立った）。読み込んだあと `fixFaceWeights`（`riderPose.ts`）で、乗り手の空間で `Head` の関節より上、|x| < 0.12m、z > 0.02m（後頭部）の頂点を、`Head` だけに重み 1 で付け直す（判定は乗り手の空間で行う。glb はメッシュを Y 軸まわりに 180° 回して置いているため、メッシュの空間の前後と逆になる）。頂点のデータは複製で共有するので、1 回だけ直す（`geometry.userData` に印を付ける）。glb は変えない。
- テクスチャ：届いた glb のテクスチャは 4096 × 4096（JPEG 4.0MB）。画面の乗り手は縦 150px 程度なので、1024 × 1024（JPEG 品質 88、0.32MB）に縮めて glb に入れ直した（glb 全体は 4.6MB → 0.93MB）。スマホの GPU メモリ（4096² は mipmap 込みで約 90MB）と、ダウンロード量のため。元の大きさは `blender/tonakai_tento_fixed.blend` に残る。

### 姿勢の表し方
姿勢（ポーズ）は、**乗り手の空間**（乗り手の原点から。右 +X、上 +Y、後ろ +Z）での値の組で表す。

| 部位 | 値 | 骨への掛け方 |
|---|---|---|
| 体幹（腰、背骨、胸、首、頭） | 前後の曲げ・横の傾き・ひねり（rad） | 骨の元の向き W0 に、乗り手の空間の回転 R を前から掛ける（W = R · W0） |
| 腰の位置 | 下げる量・前後（m） | `Hips` の位置に足す |
| 腕と脚（上腕、前腕、太もも、すね、足） | 骨の向き（単位ベクトル） | 元の骨の向き ŷ0 を向き d へ回す最小の回転 S に、親の体幹の回転 F を前から掛ける（W = F · S(ŷ0 → d) · W0）。腕は胸の、脚は腰の回転についていく |

- 骨のローカルの回転は `親の W⁻¹ · W` で求め、根元から順に決める。手は前腕に付いたまま（元の相対の向き）。
- 姿勢を混ぜるときは、角度と位置は重み付きの和、向きは重み付きの和を正規化する。混ぜた結果から骨の回転を一度だけ計算する。

### 姿勢と重み
| 姿勢 | 内容 | 重み（目標） |
|---|---|---|
| `sit`（基本） | 背もたれに少し寄りかかって座る。ひざを曲げて脚を前へ、両手でソリの左右の縁をつかむ | 常に 1（ほかの姿勢は、ここからの差として足す） |
| `lean` | 上体を曲がる向き（内側）へ傾け、少しひねる。内側の手を縁に寄せ、外側の腕を伸ばす | `vx / sled.maxLateralSpeed`（−1..1。左右で符号） |
| `sharp` | 深く傾け、曲がる向きへ大きくひねり、外側の腕で体を支える | 急旋回中（`dashTime > 0` かつ地上）1 × 向き |
| `tuck` | 前かがみで身を低くし、ひじを曲げて前の縁をつかむ | ブースト中 1 |
| `air` | 両腕を横へ広げ、脚を少し伸ばす | 浮いている間 1 |
| `cheer` | 両腕を上げる。上体を少し反らす | ゴールの後（`sim.finished`）1 |
| `dodge` | ニアミスの回避（REQ-SLED-28）。避ける側へ上体を大きく倒して腰を落とし、障害物の側の腕を高く掲げ、上体を障害物のほうへひねって見送る。反対の手は縁をつかみ、脚は避ける側へ寄せる | ニアミスから `rider.dodgeHold` 秒の間 1 × 避ける向き（障害物と反対。右が正）。入りは時定数 `rider.dodgeIn`、戻りは `rider.dodgeOut` |

- 重みは目標へ時定数 `rider.blendTime` で近づける（`1 − exp(−dt / τ)`。REQ-SLED-27）。`cheer` と `air` があるときは、`lean`・`sharp`・`tuck`・`dodge` を弱める（`× (1 − max(air, cheer))`）。
- `dodge` があるときは、`lean` と `sharp` を `× (1 − |dodge|)` で弱める（回避の姿勢を崩さないように）。上体の傾きには `dodge × rider.dodgeRoll` を足す。

### 反動（REQ-SLED-24、25）
減衰振動のばね（002 の振り出しと同じ形。1/120 s で小分けに進める）を 3 つ持ち、体幹の角度に足す。
- 横の揺れ：横の加速度（描画フレーム間の vx の変化 ÷ dt）× `rider.swayPerAccel` を目標にし、上体の横の傾きに足す（慣性で外へ振られ、ゆり戻す）。
- 前後の揺れ：イベントで速度を与える。衝突 `crash` は前へ `rider.crashPitch`、着地 `land` は前へ少し・腰を下げる（浮いていた時間に応じて `rider.landDip` まで）、ジャンプ `jump`・`hop` は後ろへ少し。
- 身をすくめる：ニアミス `nearMiss` で、障害物と反対の向きへ `rider.flinchRoll` の速度を与える。
- 細かい揺れ：速さの割合 × `rider.shake` の大きさで、2 つの正弦波の和（約 11 Hz と 17 Hz）を体幹の前後と横に足す。

### 調整値（`rider` セクション）
| キー | 初期値 | 単位 | 範囲 | 説明 |
|---|---|---|---|---|
| `rider.blendTime` | 0.12 | s | 0.02–0.5 | 姿勢の重みが目標に近づく時定数 |
| `rider.leanRoll` | 0.35 | rad | 0–0.8 | `lean` の重み 1 での上体の傾き |
| `rider.sharpRoll` | 0.3 | rad | 0–0.8 | `sharp` で足す傾き |
| `rider.sharpTwist` | 0.45 | rad | 0–1 | `sharp` で曲がる向きへのひねり |
| `rider.tuck` | 0.55 | rad | 0–1 | `tuck` の前かがみ |
| `rider.swayPerAccel` | 0.012 | rad/(m/s²) | 0–0.05 | 横の加速度による上体の揺れ（最大 ±0.35 rad） |
| `rider.springFreq` | 11 | rad/s | 4–30 | 反動のばねの固有角振動数 |
| `rider.springDamping` | 0.4 | — | 0.1–1 | 反動のばねの減衰比（小さいほど揺れが残る） |
| `rider.crashPitch` | 14 | rad/s | 0–25 | 衝突で前へつんのめる速さ |
| `rider.landDip` | 5 | rad/s | 0–15 | 着地の沈み込みの速さ（浮いていた時間 0.9s 以上で最大） |
| `rider.flinchRoll` | 5 | rad/s | 0–15 | ニアミスで身をすくめる速さ |
| `rider.shake` | 0.025 | rad | 0–0.1 | 最高速での細かい揺れの大きさ |
| `rider.dodgeHold` | 0.6 | s | 0.1–2 | ニアミスの回避の姿勢を保つ時間（実時間） |
| `rider.dodgeIn` | 0.04 | s | 0.01–0.3 | 回避の姿勢へ入る時定数（素早く） |
| `rider.dodgeOut` | 0.25 | s | 0.05–1 | 回避の姿勢から戻る時定数（なめらかに） |
| `rider.dodgeRoll` | 0.45 | rad | 0–0.9 | 回避の姿勢で上体を倒す量 |

## テスト方針
| REQ | 種類 | テスト内容 |
|---|---|---|
| REQ-SLED-01, 02 | unit | 一定時間で distance が増える／速度が巡航速度に近づき、超えない |
| REQ-SLED-03 | unit | 衝突で速度が下がり、その後再び加速する。横の状態は変わらない |
| REQ-SLED-04, 05 | unit | steer に比例して targetX が動く。画面幅が違っても同じ割合なら同じ移動（正規化は SwipeInput 側で、DOM を偽装してテスト） |
| REQ-SLED-06 | unit | 1ステップで目標に瞬間移動しない／横速度が上限を超えない／動き出しの加速度と、止まるときの減速度が上限を超えない／目標を行き過ぎずに止まる／指を止めてもすぐには止まらない |
| REQ-SLED-20 | unit | 速いドラッグで sharp が立ち、遅いドラッグでは立たない（SwipeInput）／急旋回中は上限が上がって速く動く／sharpHold で終わる／sharpTurn イベント |
| REQ-SLED-21 | unit | 急旋回中に前進速度が少し下がり、最低速度は下回らない |
| REQ-SLED-22 | unit / manual | `driftTarget` と `stepDrift`（目標へ近づき、終わると行き過ぎてから戻る） |
| REQ-SLED-07 | unit | 端で止まる／端を超えて押し続けても、逆向きの入力ですぐ戻る |
| REQ-SLED-08 | unit | 入力がなければ targetX は変わらない |
| REQ-SLED-09 | unit | 縦の移動は steer に入らない（SwipeInput） |
| REQ-SLED-10, 12 | unit | 速い動きはフリック、遅い動きはフリックでない |
| REQ-SLED-11, 13 | unit | フリックでダッシュ距離だけ移動／ダッシュ中の逆フリックで反転 |
| REQ-SLED-14, 15, 17 | unit | 2本目の指を無視／マウスも同じ／cancel でフリックなし（偽の PointerEvent でテスト） |
| REQ-SLED-16 | unit | 無効の間の入力は捨てる |
| REQ-SLED-18 | unit | 同じ入力列を2回流すと完全に同じ状態になる |
| REQ-SLED-19 | manual | 実機で傾きが自然に見える |
| REQ-SLED-23 | unit / manual | 骨格付きの glTF なら `createSkinned` が複製を返し、骨のない・ない場合は `null`。`RiderView` は骨がなければ仮アセットを使う |
| REQ-SLED-24〜27 | unit / manual | `riderPose`：重みの目標（横の速さ、急旋回、ブースト、空中、ゴール）／重みが時定数で近づき、フレームの刻みによらない／ばねがイベントで動いて戻る／骨の回転の計算（向きの指定どおりに骨が向く、混ぜた結果が姿勢の間にある） |
| NFR-SLED-01 | unit | 入力イベントのあと、最初の drain で反映される |
| NFR-SLED-02 | manual | 実機での操作感 |

SwipeInput のテストは、Vitest の node 環境で `EventTarget` を使った偽の要素に、`PointerEvent` 相当のイベントを送って行う。

## 却下した案
| 案 | 却下した理由 |
|---|---|
| ばね・ダンパー（2次系）で追従 | パラメータが直感的でない。行き過ぎて揺れるので狙った位置に止めにくい（2026-12-05、ソリの重みでもオーナーが慣性の案を選んだ） |
| 目標への時定数＋速度上限で追従（初版） | ほとんど遅れずに付いてきて、ソリの重みが感じられなかった（2026-12-05 のオーナーの指摘）。加速度・減速度の上限の方式に変更 |
| フリックをドラッグ中にも判定 | 速いドラッグと区別できない（002 Q2） |
| 横位置を画面上の指の位置に合わせる（絶対指定） | 指で画面が隠れる（002 Q1） |
