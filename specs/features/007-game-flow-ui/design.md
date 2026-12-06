---
id: 007-game-flow-ui
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-06
---

# 007 ゲームフロー・UI — 設計

## 概要
画面の状態遷移を、DOM に依存しない純粋な `flow.ts`（状態とイベントから次の状態を返す）で表し、`core/App.ts` がそれを使って sim・描画・UI をつなぐ。
UI はすべて `#ui` の中の DOM で作る。`#ui` は `pointer-events: none` なので、スワイプは下の `#app` に届く。ボタンだけは `pointer-events: auto` にして、押した操作を `#app` に届けない（REQ-FLOW-10）。

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-FLOW-01, 02, 04, 07, 09 | `core/flow.ts` の `nextFlow`、`core/App.ts` |
| REQ-FLOW-01 | `ui/GameScreens.ts`（タイトルのメニュー）、`render/game/TitleRiders.ts`（四つん這いの乗り手 4 人）、`riderPose.ts` の `CRAWL` |
| REQ-FLOW-10 | `ui/tapButton.ts`（すぐ反応するボタン） |
| REQ-FLOW-12 | `sim/stage/difficulty.ts` の `applyDifficulty`、tuning の `difficulty` |
| REQ-FLOW-03 | `ui/Hud.ts` |
| REQ-FLOW-04 | `GameSim` の `finished`、`finishTime`（ゴールの前後区間をソリの前端が越えたとき） |
| REQ-FLOW-04 | ゴール演出：`render/camera/goalCamera.ts`（カメラワーク）、`riderPose.ts` の `goalMoodFor`・`CHEER`・`GOAL_GOOD`・`GOAL_DEFEAT`（乗り手）、`render/fx/GoalFx.ts`（紙吹雪）、`GameView`（つなぎ込み） |
| REQ-FLOW-05 | `sim/scoring/finalScore.ts` |
| REQ-FLOW-06 | `ui/screens.ts` の `ResultScreen` |
| REQ-FLOW-08 | `ui/storage.ts`（`localStorage` を try/catch で包む） |
| REQ-FLOW-08 | `ui/storage.ts` の `bestKey`（難易度ごとの保存キー） |
| REQ-FLOW-11 | `ui/WipeFrame.ts`（枠の DOM と位置）、`render/game/Wipe.ts`（カメラ、描く物の絞り込み、描画）、`GameView.draw`、`App`（表示する画面と、枠の位置を描画に渡す） |

## 状態遷移
```
        press:start          3s              goal            1.6s
 title ───────────▶ countdown ───▶ playing ─────────▶ goal ─────────▶ result
   ▲                  │  ▲           │  ▲                              │ │
   │                  │  │           │  │                              │ │
   │         hidden ▼  │ swipe/press:resume                            │ │
   │               paused（再開先を覚える）                              │ │
   │                                          swipe → / press:retry ──┘ │ → countdown（リトライ）
   └──────────────────────────────────── swipe ← / press:title ─────────┘
```
```ts
export type Phase = 'title' | 'countdown' | 'playing' | 'paused' | 'goal' | 'result';
export type FlowEvent =
  | { type: 'swipe'; dir: -1 | 1 } | { type: 'tick'; dt: number }
  | { type: 'hidden' } | { type: 'goal' }
  | { type: 'press'; action: 'start' | 'retry' | 'title' | 'resume' };   // ボタン（REQ-FLOW-10）
export interface FlowState { phase: Phase; timer: number; resumeTo: 'countdown' | 'playing' | null }
export function nextFlow(s: FlowState, e: FlowEvent, t: FlowTuning): FlowState;   // 純粋
```
- `App` は `nextFlow` の結果を見て、フェーズが変わったときに副作用（sim の作り直し、画面の切り替え、入力の有効化、保存）を行う。
- 入力の有効化：`playing` のときだけ `SwipeInput.setEnabled(true)`。
- sim を進めるのは `playing` と `goal`（`goal` 中は操作なしで走り続け、スローにする）。
- タイトルではスワイプで始めない（ステージと難易度をボタンで選ぶため。選んでいる途中の誤操作で始まらないように）。
- ボタンの `press` は、そのボタンを出している画面でだけ効く（`start` は title、`retry`・`title` は result、`resume` は paused）。

## タイトル画面（REQ-FLOW-01）
- **メニュー**：`GameScreens` が持つ画面の中の状態（flow のフェーズではない）。
  - `stage`（ステージを選ぶ）：ステージごとのボタン。ボタンにはステージ名と、ふつうの自己ベスト（`BEST 12,345（A）` か `BEST ―`）。
  - `difficulty`（難易度を選ぶ）：選んだステージ名、「ふつう」「むずかしい」のボタン（それぞれの自己ベストを添える）、「← ステージをえらぶ」のボタン。
  - 難易度のボタンで `App` に `(ステージ, 難易度)` を渡し、`App` は sim をそのステージ・難易度で作り直してから `press:start` を送る。
  - ページを開いたときは `stage` から。タイトルに戻ったときは、前に選んだステージの `difficulty` から（すぐ遊び直せるように）。
- **配置**（縦画面）：上に「ジェットソリ（仮）」（上端から `safe-area + 14vh`）。右上に音のボタン（008 の位置のまま）。中央（画面の高さの約 25〜60%）は乗り手 4 人のために空けておく。下にメニュー（下端から `safe-area + 6vh`）。背景を暗くする膜は画面の上と下だけに掛け、中央は 3D がよく見えるようにする。
- **ステージの一覧**：`main.ts` が `AppDeps.stages` に渡す。今はステージ 1 だけ。`?stage=test` のときはテスト用ステージだけ。
- **四つん這いの乗り手 4 人**（`render/game/TitleRiders.ts`）
  - 乗り手のモデル（`player.rider`。骨格付き）を 4 体作り、`riderPose.ts` の `CRAWL` の姿勢にする。`CRAWL` は「体を前へ 90° 倒す前」の乗り手の空間で書く：太もも −Z（倒すと真下）、すね −Y（倒すと後ろへ寝る）、腕 −Z（倒すと真下）、頭を上げる（倒すと前を向く）。モデルを X 軸まわりに −90° 回して前へ倒し、ひざと手の一番低い所が地面に着く高さに持ち上げる（骨の位置から計算する）。そこから `title.riderSink` だけ沈め、ひざと手が少し雪に埋もれているように見せる。
  - 置く所：スタート地点の道の上、ソリの原点から前方 `title.ahead[i]`、横 `title.x[i]` の 4 か所（i = 0 が奥・左、3 が手前・右。画面では左上から右下へ斜めに並ぶ）。向きはカメラの方へ `title.yaw`（道の向きからの回転）。
  - 動き：それぞれ違う位相で、体をゆっくり上下させ（`title.bobAmp`、`title.bobFreq`）、頭を少し左右にかしげる。
  - 足元に、ソリの影と同じ描き方の柔らかい影（幅 0.32m × 長さ 0.5m の楕円）を、体の中ほどの地面に敷く（浮いて見えないように）。
  - カメラ（カメラワーク）：タイトルの間は追従カメラの代わりに、`title.shots` の撮り方を順に使う（`render/game/titleCamera.ts`。純粋）。
    - 撮り方は、カメラの位置 `eye` と見る点 `look` を、開始と終わり（`eyeEnd`、`lookEnd`）の 2 組で持つ。どれも「ソリの原点からの前方の距離、横の位置、道からの高さ」（m）。`duration` 秒の間に、開始から終わりへなめらかに（smoothstep）動かす。縦の視野角は `fov`。
    - `duration` が過ぎたら次の撮り方へカット（切り替え）で移り、最後のあとは最初に戻る。タイトルに入るたびに最初の撮り方から始める。
    - 撮り方：**全体**（後ろの少し高い所から 4 人を斜めに見下ろし、少し寄る）→ **ドアップ**（手前の 1 人の顔の正面、低い所から大写しにして、ゆっくり寄る）→ **望遠風**（4 人の正面のずっと先、低い所から狭い画角で見て、列を圧縮して見せる。見る点を横へゆっくり流す）→ **上から**（4 人の真上近くから見下ろし、ゆっくり上がる）。
    - 上からの撮り方でカメラの上の向きが定まらないよう、見る点は真下からずらす（真上には置かない）。
    - カウントダウンでは sim を作り直すときに追従カメラへ戻る（視野角も追従カメラが戻す）。
  - 値は縦画面（390×844）の画面写真で比べて決めた（4 人が画面の高さの約 45〜65% に、左上から右下へ斜めに並ぶ）。
  - **乱雑に置いたソリ**：4 人の後ろ（前方 8〜12m）に、ソリのモデル（`player.sled`。乗り手と炎なし）を `title.sleds` の 4 台置く。乗り手は乗せない（オーナーの指示「タイトルでは乗せなくていい」）。色はプレイヤー（元の色）とライバル 3 色（013 の `RIVAL_COLORS`。走るときと同じティント）。それぞれ向き `yaw`、横の傾き `roll`（±π/2 で横倒し、π で逆さま）、前後の傾き `pitch` を持つ。高さは、回したあとの形の一番低い所が道の雪の高さに来るように計算し、そこから `title.sledSink` だけ沈めて、少し雪に埋もれさせる。足元にソリの影と同じ柔らかい影（幅 0.55m × 長さ 0.75m の楕円）を、回したあとの形の真ん中の下に敷く。上からの撮り方では、ソリは画面の上の端に少し入る（4 人を画面の中ほどに置くことを優先した）。
  - **埋もれた所の圧雪**（`render/snow/imprint.ts`）：4 人とソリの、雪の面（道の雪の高さ）より下に出た部分の形を、上から見た跡（2cm 角のマスごとの、雪の面からの深さ）にする。跡は作るときに 1 回だけ計算する（三角形を上から見て塗り、マスの中心の高さを補間する。骨格付きのモデルは四つん這いの姿勢で変形した頂点を使う）。跡の周り（外側 `snow.rimRadius` を中心に幅 `snow.rimWidth`）を、押し出された雪の盛り上がりにする。深さは半径 10cm でなだらかにぼかす（近くの雪の網目は 10cm × 15cm。細かい形のままだと、くぼみの角が立つ）。4 人は同じ形・同じ姿勢なので、跡は 1 人分だけ作って使い回す（起動時の計算は PC で約 40ms）。
    - タイトルの間、跡を動的圧雪（012 REQ-SNOW-03）に描き込む：R（沈み込み）は 深さ ÷ `snow.snowDepth`、G（盛り上がり）は `snow.rimStrength` × 跡の深さに応じた強さ（雪の深さの半分以上沈む所で最大）。ソリの跡と同じく、押し固めた雪の色・光沢・陰影になり、物は押し固めた雪の底に収まって見える。
    - 描き込むのは、タイトルに入ったとき・道や置き場所が変わったとき・動的圧雪が消されたときだけ（毎フレームは描かない）。カウントダウンで動的圧雪を消すので、プレイには残らない。
  - タイトルの間だけ表示し、プレイヤーとライバルのソリ（乗り手を含む）は隠す。カウントダウンに入ったら元に戻す。
  - マテリアルはプレイヤーの乗り手と共有し、光源も同じなので、新しいシェーダーは作らない。

## ゴール演出（REQ-FLOW-04）
- 順位の種類：`goalMoodFor(place, totalRacers)`。1 位は `win`、最下位（2 人以上のとき）は `defeat`、ほかは `good`
- カメラ（`goalCameraPose`。純粋）：ゴールからの実時間で、ソリの真後ろ（距離 `goal.camera.startRadius`）から、順位ごとの斜め前（`goal.<種類>.angle`、`radius`、`height`）へ `swingTime` かけて円弧で回り込み、視野角も順位ごとの値へ移す。回り込んだ後は `swayDelay` 後から左右にゆっくり揺らす。リザルト画面の裏でも続ける。座標はソリの原点からの [前方, 横, 高さ]（道に沿う）
- 乗り手：`win` は両手を上げる `CHEER` と体の揺れ、`good` は片手を上げる `GOAL_GOOD` とうなずき、`defeat` は前へうなだれる `GOAL_DEFEAT` と首振り。重みは走る姿勢と同じばねで移る
- 紙吹雪（`GoalFx`）：`Points` 1 つのリングバッファ（`goal.confetti.max` 粒）。ゴールの瞬間に `burst` 粒を噴き上げ、`showerTime` の間は上から `showerRate` 粒/s 降らせる。重力・空気抵抗・ひらひら揺れで動かし、寿命で消す。始めるとき（リトライ）に消す。乱数は見た目だけなので sim の乱数を使わない
- 1 位のときだけ、日の光を `goal.winSunScale` 倍に強める（始めるときに戻す）

## ボタン（REQ-FLOW-10）
- `ui/tapButton.ts` の `tapButton(label, onPress)` で作る `<button>`。
- 「押しても反応が悪い」原因：リザルトの操作はスワイプだけで、タップ（指をほとんど動かさない）は無視されていた。また、`#app` の `SwipeInput` が `pointerdown` で指をキャプチャするため、`#ui` の要素で `click` が起きないことがある。
- 対策：`pointerdown` から `pointerup` までを `stopPropagation` して `#app` に渡さない。`pointerup` が `pointerdown` と同じ指で、ボタンの矩形の内側（外へ `16px` までの余裕）なら、その場で押したことにする（`click` を待たないので遅延がない。指が少し動いても押せる）。キーボードの `click`（`detail === 0`）も受ける。`touch-action: manipulation`。押した瞬間に `:active` で少し縮めて、押せたことを見せる。
- 同じボタンを続けて押しても、フェーズが変わったあとは効かない（`press` は画面ごとに効く）。

## 難易度（REQ-FLOW-12）
```ts
export type Difficulty = 'normal' | 'hard';
export function applyDifficulty(stage: StageDef, d: Difficulty, t: DifficultyTuning): StageDef;  // 純粋
```
- `normal` はステージ定義をそのまま返す。
- `hard` は区間ごとに、`obstacleChance × difficulty.hard.obstacleChanceScale`（1 まで）、`maxObstacles + difficulty.hard.maxObstaclesAdd`、`rowSpacing × difficulty.hard.rowSpacingScale`、`cruiseSpeed × difficulty.hard.cruiseSpeedScale`。基準タイム `parTime` は巡航速度の倍率で割る。ID・名前・シード・コース・ランクのしきい値は変えない（コースの形は同じ。障害物の配置は変わる）。隙間を残す規則は 004 の生成がそのまま守る。
- ライバル（013）は区間の巡航速度に合わせて走るので、むずかしいでは一緒に速くなる。
- `App` は `(ステージ, 難易度)` ごとに結果を覚えておき、同じ組では同じ `StageDef` を使う。`GameView.useStage` は、コースと長さが同じなら道と地面を作り直さない（難易度を変えても作り直さない）。
- 自己ベストの保存キー：`bestKey(stageId, d)`。`normal` は `stageId`（これまでの記録をそのまま使う）、`hard` は `stageId@hard`。

## 最終スコア（`finalScore.ts`）
```
clearBonus = score.clearBonus（1000）
timeBonus  = max(0, round((parTime - time) * score.timeBonusPerSecond))（100点/秒）
total      = points + clearBonus + timeBonus
rank       = total ≥ S ? 'S' : total ≥ A ? 'A' : total ≥ B ? 'B' : 'C'
```
ステージ1のしきい値は S 25000 / A 15000 / B 9000（実機で調整）。
- 決め方（2026-12-04、実装時）：sim で試走させると、隙間を正確にたどる自動操作で約 35,000 点（57 秒、衝突 0）、まったく操作しないと約 7,700 点（90 秒、衝突 15）になった。操作しないと B に届かず、完璧に近いと S になるよう置いた。
- 011（坂とカーブ）を入れたあとの試走：自動操作で約 34,000 点（52 秒）、操作しないと約 8,450 点（86 秒）。B を 9000 に上げた。

## 画面（DOM）
| 画面 | 内容 |
|---|---|
| タイトル | ゲーム名「ジェットソリ（仮）」、音のボタン、四つん這いの乗り手 4 人、ステージ選び → 難易度選び（上の「タイトル画面」） |
| カウントダウン | 画面中央に大きく 3 / 2 / 1 / GO! |
| HUD | 上端：進み具合のバー。上段左：タイム `00:42.31`、上段右：スコア。中央上：コンボ `×12 COMBO`（倍率も）。下段左：速度 `162 km/h`。下段：ブーストゲージ（満タン付近で光る） |
| ゴール | 中央に「GOAL!」 |
| リザルト | ランク（大）、ステージ名と難易度、タイム、最終スコア、内訳の表、NEW BEST!、下の左に「タイトルへ」、右に「リトライ」のボタン |
| 一時停止 | 「一時停止中」「再開」のボタン |
- 文字は 14px 以上、白文字に濃い縁取り（`text-shadow`）。
- HUD の更新は毎フレームだが、値が変わったときだけ `textContent` を書き換える。

## ワイプ（REQ-FLOW-11）
- **枠（DOM）**：`ui/WipeFrame.ts` が `#ui` に `.wipe` を置く。位置は CSS で決める：左 12px、上 `env(safe-area-inset-top) + 86px`（HUD の上段とコンボの行の下。コンボの文字が長いと、上段の下すぐでは重なるため）、幅 `min(30vw, 30vh × 0.8, 170px)`、縦横比 4:5、白い枠 3px、角の丸み 3px、影。`pointer-events: none`。表示・非表示は `visibility` で切り替え（隠している間も位置を測れるように）。
- **描画**：同じ `WebGLRenderer` で、画面を描いたあとに枠の内側（`clientLeft/Top` から `clientWidth/Height`）だけへ、`setViewport` と `setScissor` で描く。描き先は画面（null）なので、シェーダーは本編の画面用と同じものを使い、新しく作らない（006 NFR-FEEL-02）。画面効果（後処理）は通さない。
- **描く物の絞り込み**：three のレイヤー 1 を「ワイプ」にする。ソリ（`SledView` の全体と影）、炎、雪しぶき、近くの路面、空、遠くの山、**すべての光源** をレイヤー 1 にも入れ、ワイプのカメラはレイヤー 1 だけを見る。光源の数が本編と同じなので、シェーダーも同じになる。建物・配置物・細氷・光のにじみ・速度線は描かない。
- **カメラ**：`wipeCameraPose`（純粋）。ソリの「坂の向き」の回転 Q（ヨー −heading、ピッチ atan(勾配 + 路面の起伏の傾き)、ロール atan(バンク + 起伏の横の傾き)。`SledView` に渡すのと同じ値。操作による傾き・振り出し・トリックの回転は入れない）で、ソリの原点から Q·(0, `wipe.height`, −`wipe.distance`) の位置に置き、カメラの上も Q·(0, 1, 0) にする（坂の上り下り・起伏・バンクで一緒に傾き、上り坂でも雪にめり込まない）。見る点は乗り手の頭の骨（`Head`）の位置から Q·(0, `wipe.faceLift`, 0)。骨格がないときは Q·(0, `wipe.lookHeight`, 0)。位置と見る点は **ソリに対する相対** で持ち、時定数 `wipe.follow` でなめらかに追う（ワールドで追うと、速いときに 速さ × 時定数 だけ置いていかれ、カメラがソリの横や後ろに回って乗り手が映らなくなる。ソリの移動・跳躍にはそのまま付いていき、坂の向き・頭の動きの変化だけをなめらかにする）。視野角 `wipe.fov` を狭くし、顔の高さの所から顔と胸を大きく映す（バストアップ。ソリは下の縁に少し入る）。
- **位置の受け渡し**：`App` は画面の大きさが変わったときと、HUD を出す画面に入ったときに `WipeFrame.rect()`（キャンバスに対する CSS px）を測り、`GameView.setWipe(rect | null)` に渡す。`null` のときは描かない。

| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `wipe.fov` | 14 | 度 | ワイプのカメラの縦の視野角 |
| `wipe.distance` | 2.0 | m | ソリの原点からカメラまでの前方の距離（坂の向きの空間） |
| `wipe.height` | 1.0 | m | カメラの高さ（ソリの原点から。坂の向きの空間） |
| `wipe.lookHeight` | 0.8 | m | 骨格がないときの見る点の高さ（ソリの原点から） |
| `wipe.faceLift` | −0.02 | m | 頭の骨から見る点までの高さ（顔がワイプの上寄りに来て、胸まで映る） |
| `wipe.follow` | 0.06 | s | カメラがソリに対する位置・見る点・上の向きを追う時定数 |

## テスト用ステージ
URL に `?stage=test` を付けると、長さ 150m の短いステージ（`src/data/stages/test.json`）で遊べるようにする。E2E テストでゴールとリザルトまで確かめるため。通常のプレイには影響しない。

## 実装時の補足（2026-12-04）
- `App` はフェーズを `body[data-phase]` に書き出す。E2E テストはこれを見て遷移を待つ。
- ゲーム内の時間（タイム）はスローを反映した sim の時間。ゴール後も sim は `goalTimeScale` 倍で進むが、タイムは `finishTime` で確定する。
- 一時停止からカウントダウンへ戻るときは、カウントダウンを最初からやり直す。
- 自己ベストは `localStorage` のキー `jet-sled:best:<ステージID>` に保存する。保存できないときはメモリに持ち、そのページを開いている間は表示できる。
- HUD のコンボは `×12 COMBO  1.5x` の形で、2 以上のときだけ出す。
- 画面の文字は、すべてスワイプの案内だけにし、ボタンは置かない。PC ではマウスのドラッグでも操作できる（2026-12-06 に変更：画面の操作はボタンで行う。REQ-FLOW-10）。
- `?stage=test` のテスト用ステージは 150m、巡航速度 60m/s（実プレイで約 3 秒）。2026-12-05 に 400m から短くした（オーナーの指示「E2Eテスト長いから、1部区間走るだけでいいよ」。ソフトウェア描画の E2E の環境では 1 回の通しプレイに 1 分近く掛かり、制限時間を超えていたため）。
- ページのアイコンは空（`data:,`）にして、favicon の 404 がコンソールエラーにならないようにした。

## 調整値（tuning の `flow`・`score` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `flow.countdown` | 3 | s | カウントダウンの長さ |
| `flow.goalDuration` | 1.6 | s | ゴールからリザルトまで |
| `flow.goalTimeScale` | 0.35 | 倍 | ゴール演出中の時間の進み |
| `score.clearBonus` | 1000 | 点 | クリアボーナス |
| `score.timeBonusPerSecond` | 100 | 点/s | 基準タイムより1秒速いごとの得点 |

## 調整値（tuning の `difficulty`・`title` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `difficulty.hard.obstacleChanceScale` | 1.3 | 倍 | むずかしいの、列に障害物を置く確率の倍率（1 まで） |
| `difficulty.hard.maxObstaclesAdd` | 1 | 個 | むずかしいの、1 列の障害物の最大数に足す数 |
| `difficulty.hard.rowSpacingScale` | 0.85 | 倍 | むずかしいの、列の間隔の倍率 |
| `difficulty.hard.cruiseSpeedScale` | 1.08 | 倍 | むずかしいの、巡航速度の倍率（基準タイムはこれで割る） |
| `title.ahead` | [6.6, 5.4, 4.2, 3.0] | m | タイトルの乗り手 4 人の、ソリの原点から前方への距離（奥・左から順） |
| `title.x` | [−0.95, −0.32, 0.32, 0.95] | m | 同じく横の位置（道の中心から。右が正） |
| `title.yaw` | 2.75 | rad | 乗り手の向き（道の前方からの回転。π でカメラの方を向く。少し左を向かせて横顔と四つん這いの形を見せる） |
| `title.bobAmp` | 0.02 | m | 体の上下の揺れの大きさ |
| `title.bobFreq` | 0.8 | Hz | 体の上下の揺れの速さ |
| `title.shots` | 下の表 | — | タイトルのカメラワーク（REQ-FLOW-01） |
| `title.sleds` | 下の表 | — | 4 人の後ろに乱雑に置くソリ（REQ-FLOW-01） |
| `title.sledSink` | 0.15 | m | 置いたソリを雪に沈める深さ |
| `title.riderSink` | 0.06 | m | 四つん這いの乗り手を雪に沈める深さ（ひざと手が少し埋もれる） |

`title.sleds`（ahead・x は m、yaw・roll・pitch は rad。color は `player`（元の色）か、ライバルの色の番号 0〜2）
| 置き方 | color | ahead | x | yaw | roll | pitch |
|---|---|---|---|---|---|---|
| 普通に置く | player | 9.0 | −1.7 | 0.5 | 0 | 0 |
| 横倒し | 0（シアン） | 8.3 | 1.1 | −0.9 | π/2 | 0 |
| 逆さま | 1（ライム） | 10.8 | 0.1 | 2.2 | π | 0 |
| 普通に置く（斜め） | 2（ピンク） | 11.8 | 2.0 | −2.6 | 0 | 0 |

`title.shots`（eye・look は [前方 m, 横 m, 高さ m]。ソリの原点から。4 人は前方 3.0〜6.6m、横 −0.95〜0.95m）
| 撮り方 | duration（s） | fov（度） | eye → eyeEnd | look → lookEnd |
|---|---|---|---|---|
| 全体 | 4.5 | 62 | [−2, 0, 2.0] → [−1.2, 0, 1.8] | [5, 0, 0.2] → [5, 0, 0.2] |
| ドアップ | 3.5 | 30 | [1.3, 0.25, 0.42] → [1.6, 0.36, 0.4] | [2.3, 0.66, 0.44] → [2.3, 0.66, 0.44] |
| 望遠風 | 4.5 | 10 | [−22, −1.2, 0.5] → [−22, 1.2, 0.5] | [4.8, −0.5, 0.25] → [4.8, 0.5, 0.25] |
| 上から | 4 | 45 | [4.0, 0, 10] → [4.0, 0, 12] | [4.5, 0, 0] → [4.5, 0, 0] |

値は縦画面（390×844）の画面写真で、4 人や顔が上のタイトルの文字と下のメニューの間に来るように決めた（ドアップは見る点を顔より少し上にして、顔を画面の中ほどに下げる）。

## 調整値（tuning の `goal` セクション。REQ-FLOW-04）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `goal.camera.swingTime` | 1.35 | s | 真後ろから斜め前へ回り込み終わるまで |
| `goal.camera.startRadius` / `startHeight` | 5.5 / 2.3 | m | 回り込む前のカメラの、ソリからの距離と高さ |
| `goal.camera.startLookAhead` / `startLookY` | 8.0 / 0.9 | m | 回り込む前に見る点（前方、高さ） |
| `goal.camera.lookAhead` | 0.15 | m | 回り込んだ後に見る点の前方 |
| `goal.camera.swayDelay` / `swaySpeed` / `swayAmp` / `swayRamp` | 1.2 / 0.85 / 0.16 / 0.8 | s / rad/s / rad / s | 回り込んだ後の左右の揺れ |
| `goal.winSunScale` | 1.28 | 倍 | 1 位のときの日の光の強さ |
| `goal.confetti.max` | 180 | 粒 | 同時に出せる紙吹雪の数 |
| `goal.confetti.size` / `opacity` | 0.24 / 0.95 | m / — | 粒の大きさと不透明度 |
| `goal.confetti.gravity` / `maxFall` / `drag` | 5.5 / 2.4 / 1.4 | m/s² / m/s / 1/s | 重力、落ちる速さの上限、空気抵抗 |
| `goal.confetti.flutterSpeed` / `flutterAmp` | 5.5 / 0.9 | rad/s / m/s | ひらひら揺れ |
| `goal.confetti.life` | [2.0, 1.8] | s | 寿命（最小、乱数で足す幅） |
| `goal.confetti.burstArea` | [7.0, 6.0, 1.5, 0.6, 1.8] | m | 噴き上げる粒の出る範囲（横幅、前後の幅、前後の中心、高さの最小、高さの幅） |
| `goal.confetti.burstSpread` | [5.5, 4.5] | m/s | 噴き上げる粒の横・前後の速さの幅 |
| `goal.confetti.showerArea` | [8.5, 8.0, 1.6, 4.2, 2.5] | m | 降らせる粒の出る範囲（並びは burstArea と同じ） |
| `goal.confetti.showerSpread` / `showerFall` | [1.6, 1.4] / 0.4 | m/s | 降らせる粒の横・前後の速さの幅、落ちる初速 |

順位ごと（`goal.win`・`goal.good`・`goal.defeat`。angle は rad で 0 が真正面・右が正、fov は度）
| 種類 | angle | radius（m） | height（m） | lookY（m） | fov | burst（粒） | burstUp（m/s） | showerTime（s） | showerRate（粒/s） | colors |
|---|---|---|---|---|---|---|---|---|---|---|
| win（1 位） | 0.52 | 3.8 | 1.12 | 0.88 | 44 | 140 | [5.5, 5.0] | 8 | 28 | 金、シアン、ピンク、白 |
| good（途中） | 0.56 | 4.3 | 1.52 | 0.82 | 50 | 95 | [4.0, 3.5] | 4 | 14 | シアン、ライム、白 |
| defeat（最下位） | 0.62 | 5.2 | 2.25 | 0.65 | 55 | 22 | [1.8, 1.5] | 0 | 0 | 淡いブルーグレー、白銀 |

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-FLOW-01 | unit, e2e | カメラワーク：時間で撮り方が順に切り替わり、最後のあとは最初に戻る。撮り方の中では開始から終わりへなめらかに動く（titleCamera）。タイトルにタイトル・音のボタン・ステージのボタンが出る。ステージ→難易度→カウントダウン。戻るでステージ選びへ。タイトルではスワイプで始まらない（flow） |
| REQ-FLOW-02 | unit, e2e | 3秒で playing に遷移。カウントダウン中は入力無効 |
| REQ-FLOW-03 | e2e | HUD の各要素が表示され、時間が進む |
| REQ-FLOW-11 | unit, e2e | `wipeCameraPose`（ソリの前方・道の向き・高さ、上り坂ではカメラも坂に沿って上がり傾く、頭を見る、速く滑ってもソリの前の同じ位置にいる、坂の向きの変化はなめらかに追う）、ビューポートの上下の変換／タイトルでは隠れ、プレイ中は左上に出て HUD の上段と重ならない。プレイ中に新しいシェーダーを作らない（既存の flow の E2E） |
| REQ-FLOW-04 | unit, e2e | ゴールでタイムが確定し、操作が無効になる。ゴールのカメラは真後ろから斜め前へ回り込み、1 位ほど低く寄る。順位で乗り手の姿勢（喜ぶ・片手・うなだれ）が変わる。紙吹雪は順位で量が変わり、clear で消える（goalCelebration） |
| REQ-FLOW-05 | unit | スコアの計算とランクの境界 |
| REQ-FLOW-06 | e2e | テスト用ステージでリザルトまで進み、内訳が表示される |
| REQ-FLOW-07 | unit, e2e | 「リトライ」か右スワイプでリトライ、「タイトルへ」か左スワイプでタイトル |
| REQ-FLOW-08 | unit | 保存と読み込み。localStorage が例外を投げても動く。難易度ごとのキー |
| REQ-FLOW-09 | unit | hidden で paused、スワイプか「再開」で元の状態に戻る |
| REQ-FLOW-10 | unit, e2e | ボタンは pointerup ですぐ反応し、少し動いても押せ、外で離すと押さない。E2E でタップ（ボタン）とスワイプの両方でリザルトから移る |
| REQ-FLOW-12 | unit | ふつうはそのまま。むずかしいは障害物の確率・最大数・間隔・巡航速度・基準タイムが変わり、コースとシードは同じ。生成した列に隙間が残る |
| NFR-FLOW-01 | manual | 実機で読める |
