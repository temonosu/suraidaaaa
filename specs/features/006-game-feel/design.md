---
id: 006-game-feel
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
updated: 2026-12-06
---

# 006 爽快演出 — 設計

## 概要
ゲームの仕組み（ニアミス、コンボ、ブースト、ジャンプ、トリック、加速パネル、スロー）は sim の `GameSim` に足す。すべて固定ステップで決定的に動く。
見た目（集中線、炎、雪しぶき、文字表示、揺れ、振動）は、sim のイベントと状態を読む render・ui 側で作る。

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-FEEL-01 | `GameSim` の手前回避判定（`canClearBeforeHit`、`entity.threatened`、`entity.nearMissed`、`entity.passed`）、衝突でのニアミスの取り消し（`entity.nearMissPoints`、`entity.nearMissGauge`、`GameSim.hitObstacle`） |
| REQ-FEEL-02 | `GameSim.timeScale`、`slowTimer`、`slowCooldown`、`slowTimeScale`（滑らかな入り・抜け） |
| REQ-FEEL-03 | `sim/scoring/scoring.ts` の `addCombo`、`comboMultiplier` |
| REQ-FEEL-04, 05 | `GameSim` の `boostGauge`、`boostTime`、衝突時の分岐 |
| REQ-FEEL-06, 07 | `GameSim` の `y`、`vy`、`spin`、`spinDir` |
| REQ-FEEL-08 | ジャンプ台・加速パネルの判定（trigger） |
| REQ-FEEL-09 | `render/fx/intensity.ts`（純粋）、`SpeedLines`、`JetFlame`、`SnowSpray` |
| REQ-FEEL-10 | `render/fx/eventFeedback.ts`（純粋）、`ui/Popups.ts`、`ui/haptics.ts` |
| REQ-FEEL-11, 12 | `render/fx/screenFxState.ts`（純粋）、`render/fx/ScreenFx.ts`（後処理）、`render/fx/screenFxShader.ts`、`render/fx/Afterimage.ts`（3D残像） |
| REQ-FEEL-13 | `GameSim` の押し込みの判定（`scrape` イベント）、`render/fx/Sparks.ts`、`ui/EdgeGlow.ts` |
| REQ-FEEL-14 | `GameSim` の `surgeTimer`、`surgeSpeed`、`surgeHold`、`surging`、`surge` イベント、`eventFeedback`、`FollowCamera.kickFov`（003 の `kickFov`）、`speedLineIntensity` |
| NFR-FEEL-02 | `ScreenFx.render`（効果がないときは直接描く）、`ScreenFx.warmUp`、`GameView.warmUp`、`warmUpScene` |

## 状態の追加（GameSim）
```ts
y: number; vy: number; airborne: boolean;
spin: number; spinDir: -1 | 1;           // 回転角（rad）と向き
boostGauge: number;                       // 0..1
boostTime: number;                        // 残り時間（s）。0 なら非ブースト
timeScale: number; slowTimer: number; slowCooldown: number;
surgeTimer: number;                       // ニアミスの後のひと伸びまでの残り時間（実時間、s）。0 なら待っていない
surgeSpeed: number;                       // ひと伸びで上乗せして、まだ残っている速度（m/s）
surgeHold: number;                        // ひと伸びを保つ残り時間（実時間、s）
score: ScoreState;                        // points, combo, comboTimer, maxCombo, coins, fuels, nearMisses, tricks, smashes, crashes
```

## 1ステップの処理順（`GameSim.step(input, dt)`）
1. スロー：`simDt = dt * timeScale`。`slowTimer` と `slowCooldown` は実時間（dt）で減らす。スロー中の `timeScale` は進行度 `u = 1 − slowTimer / slowDuration` に応じ、最初の `feel.slowRampIn`（22%）で `1 → slowScale` へ smoothstep 減速、`feel.slowRampOutStart`（55%）まで `slowScale` を保ち、残り（45%）で `slowScale → 1` へ smoothstep 復帰する（`slowTimeScale`）。
2. 空中ならフリックで `spinDir` を変える（フリックは 002 の横ダッシュにも使う）。
3. 巡航速度 = 区間の `cruiseSpeed` ×（ブースト中なら `boostCruiseMultiplier`）。`stepSled`（002）。
4. 縦の運動：空中なら `vy -= gravity * simDt; y += vy * simDt; spin += spinDir * spinSpeed * simDt`。`y ≤ 0` で着地 → トリック判定。
5. 当たり判定（005）。種類ごとの処理：
   - 障害物：ブースト中なら破壊（`smash` イベント、得点、コンボ）、そうでなければ衝突（減速、コンボ 0、`crash` イベント）
   - コイン・燃料：取得（005）。コインは得点とコンボ、燃料はゲージ
   - ジャンプ台（地上のとき）：`vy = jumpVelocity`、`airborne = true`、`spinDir = vx の向き（0 なら 1）`、`jump` イベント
   - 加速パネル（地上のとき）：`speed += padBoost`、`boostPad` イベント
   - ゴール：007
6. ニアミス：走査の先読み距離を `max(collision.lookAhead, speed × nearMissDodgeTime)` に広げ、各障害物の前端までの距離 `frontGap = (e.d − halfD_e) − (sled.distance + sledHalfLength)` が `0 ≤ frontGap ≤ speed × nearMissDodgeTime` かつ地上かつ横幅が重なっている（`|x − ex| < sledHalfW + halfW`）とき `entity.threatened = true` を記録する。`!hit && !nearMissed && !airborne && entity.threatened` の状態で、目標横位置が衝突幅の外（`|targetX − ex| ≥ sledHalfW + halfW`）に出ており、かつ現在の横速度・加減速性能で残り到達時間 `frontGap / speed` 内に衝突幅の外まで避け切れる（`canClearBeforeHit`）とき、障害物の通過を待たずにその瞬間に `entity.nearMissed = true` として `nearMiss` イベント（避ける反対側を `side` に指定）、得点、ゲージ、スロー開始（クールダウン中でなければ）を発動する。ソリの後端が障害物の後端を越えたら `passed`。
   - 取り消し：発動したときに、その障害物へ加えた得点 `entity.nearMissPoints` と実際に増えたゲージ `entity.nearMissGauge` を記録する。その後、同じ障害物に衝突したら（ブースト中の破壊ではないとき。手順 5）、`points −= nearMissPoints`、`nearMisses −= 1`、`boostGauge = max(boostGauge − nearMissGauge, 0)` で取り消す。コンボは衝突で 0 になるので戻さない。最大コンボ、スロー、画面効果、`nearMiss` イベントはそのまま（出てしまった演出は戻せないため）。敵 NPC との接触（REQ-RIVAL-04。軽い接触でコンボも保つ）では取り消さない
7. ゲージ：`boostGauge ≥ 1` かつ非ブーストなら `boostTime = boostDuration`、`speed += boostKick`、`boost` イベント。ブースト中は `boostGauge = boostTime / boostDuration`。
8. コンボの継続時間を `simDt` で減らし、0 になったらコンボを 0 にする。
9. ニアミスの後のひと伸び（REQ-FEEL-14）：
   - ニアミスのたびに `surgeTimer = max(vfx.nearMissDuration, vfx.flashDuration)`（画面効果の長さ。実時間なので dt で減らす）。続けてのニアミスでは置き直すので、最後の画面効果が終わったときに1回だけになる
   - `surgeTimer` が 0 になったら、ゴール前なら、そのステップで一気に `add = max(feel.surgeSpeed − surgeSpeed, 0)` を `speed` と `surgeSpeed` に足し、`surgeHold = feel.surgeHold`、`surge` イベントを出す
   - 毎ステップ、まず巡航速度へ戻る動き（002 の `stepSled`）がすでに減らした分を `surgeSpeed ×= exp(−simDt / sled.accelTau)` で差し引く（引きすぎて巡航速度を下回らないように）
   - `surgeHold > 0` の間（実時間で減らす）は、減った分を足し直して上乗せを `feel.surgeSpeed` に保つ
   - 保つ時間が終わったら、残りを `drop = surgeSpeed × (1 − exp(−simDt / feel.surgeTau))` だけ減らし、`speed` からも同じだけ引く（`accelTau` は長いので、それとは別に短い時間で戻す）
   - `surging`（`surgeSpeed > 0`）の間は、集中線をブースト中と同じ強さにする（`speedLineIntensity(speed, boosting || surging)`。炎の色はブーストのときだけ変える）
   - `surge` イベントの演出：文字なし、揺れ 0.2、カメラの視野角を `feel.surgeFovKick` 度だけ一気に広げる（`FollowCamera.kickFov`。その後は 003 の `fovTau` でなめらかに戻る）
   - 衝突したら `surgeSpeed = 0`、`surgeTimer = 0`、`surgeHold = 0`（減速の後に引きすぎないように）

## 得点（`sim/scoring/scoring.ts`）
```
comboMultiplier(combo) = 1 + min(floor(combo / comboStep), comboMaxSteps) * comboStepBonus   // 1.0 〜 3.0
addScore(score, base, kind)：points += round(base * comboMultiplier(combo))。コンボの対象なら combo++、comboTimer = comboTimeout
トリック得点 = trickBase * max(1, round(|spin| / 2π))
```

## 演出（render / ui）
- `intensity.ts`（純粋）：`speedLineIntensity(speed, boosting)`、`flameThrust(speed)`（炎の推力 0..1）、`flameLength(thrust, boost)`（炎の長さの倍率）、`sprayRate(speed, airborne)`。
- `SpeedLines`：カメラの子として、画面の外周から中心へ伸びる線分を 48 本（LineSegments 1つ、加算合成）。毎フレーム頂点を更新する。
- `JetFlame`：`player.sled.glb` の左右のエンジンの噴射口（`NOZZLES`、ソリの原点から (±0.331, 0.40, +0.50)）から後ろへ伸びる、シェーダーの炎。左右の分をまとめ、描画は2回（炎・火花）。
  - 炎は3層の筒（頂点シェーダーで形を作る。根元の半径と長さの比は、芯 0.042m・0.7、噴煙 0.06m・1.0、にじみ 0.1m・0.85）
    - 芯：衝撃波の菱形（`pow(|sin(ax·freq·π)|, 5)` の明るい節が並び、`exp(−3.2·ax)` で弱まる）
    - 噴煙：ゆがませた雑音（fbm、3 オクターブをループなしで展開）で流れる乱れを作り、先端を雑音でぼかして消す
    - にじみ：根元で広く淡く光る（`exp(−2.1·ax)`）
    - 先へ行くほど細く（ブースト中はより鋭く）、根元から流れる圧力の波で太さが揺れ、先ほど大きく震える。縁は視線との角度で薄くする
  - 火花の筋：噴射口ごとに 18 本の線分。種ごとの位相で `fract(種 + 時間·速さ)` の寿命を回し、後ろへ飛びながら消える
  - 長さ = 1.25m × `flameLength(thrust, boost)`、`flameLength = (0.42 + 0.72·thrust)(1 + 0.52·boost)(1 + 0.12·boost)`。`thrust = flameThrust(speed) = 0.3 + 0.7·速度の正規化`
  - 色は線形の HDR 値（通常：先 (0.82,0.06,0.01)、中 (1.85,0.48,0.03)、芯 (2.65,2.05,0.75)。ブースト：先 (0.24,0.06,0.92)、中 (0.06,0.56,2.05)、芯 (1.25,2.35,2.85)）。ブーストへの切り替えは毎秒 6 の速さでなめらかに移す（`uBoost` 0..1）。ちらつきは `0.92 + 0.08·sin(42t + 10·ax)`
  - 色のトーンマップと色空間の変換は、ほかのマテリアルと同じく three の処理に任せる
- `SnowSpray`：Points 1つ（最大 160 粒）。ソリの後方から速度に応じて放出し、地面で消える。リングバッファで、毎フレームの生成はなし。
- `eventFeedback.ts`（純粋）：イベント → `{ text, className, trauma, vibrateMs }`。
  | イベント | 文字 | 揺れ | 振動 |
  |---|---|---|---|
  | crash | CRASH | 0.7 | 60ms |
  | nearMiss | NICE! +得点 | 0.15 | — |
  | smash | SMASH! +得点 | 0.3 | — |
  | boost | BOOST!! | 0.45 | 30ms |
  | jump | — | 0.1 | — |
  | trick | TRICK ×回転数 +得点 | 0.35 | — |
  | boostPad | DASH! | 0.2 | — |
  | surge | — | 0.2 | — |
- `Popups`（DOM）：`#ui` の上部中央に文字を出し、CSS アニメーションで 0.8 秒で消す。要素は 6 個を使い回す。
- `haptics.ts`：`navigator.vibrate` があるときだけ呼ぶ（iOS Safari にはない）。
- ソリの見た目：`y` と `spin` を反映。002 の傾き（REQ-SLED-19）もここで掛ける。

## 実装時の補足（2026-12-04）
- イベントは `crash`、`pickup`（得点つき）、`smash`、`nearMiss`、`boost`、`boostEnd`、`jump`、`land`、`trick`、`boostPad`、`goal`。文字表示に使うため、得点が加わるイベントには加えた得点（倍率込み）を持たせた。
- ニアミスの対象外の印として、重なっている間に一度でも空中にいた障害物は `minGap = -1` にする。
- 倍率は、得点を加える **前の** コンボ数で決める（5 コンボ目の得点は 1.0 倍、6 コンボ目から 1.5 倍）。
- トリックの回転数は `round(|spin| / 2π)`、最低 1。ジャンプ台の初速と重力の初期値では空中時間が約 0.9 秒で、ほぼ 1 回転になる。
- ブーストはゴール後には発動しない。ブースト中はニアミスと燃料でゲージを増やさない（ゲージは残り時間を表す）。
- ジェット炎は、明るい雪景色で白飛びしないよう、乗算済みの色で、下の景色を 0.45 の割合だけ覆う（`COVER`。0 なら加算合成、1 なら通常の半透明）。通常は赤〜橙、ブースト中は青。雪しぶきの粒は 0.07m、寿命 0.4 秒。
- 集中線・炎・雪しぶきの強さは、速度 25〜65 m/s の範囲で 0 から最大まで変える（`intensity.ts` の定数。実機で調整する）。
- ソリの傾き（002 REQ-SLED-19）は `render/game/sledPose.ts` の `sledTilt`（純粋）で計算し、`SledView` で、ヨー＋トリックの回転、ロールの順に掛ける。

## 画面効果（REQ-FEEL-11〜13、NFR-FEEL-02。2026-12-04 追加）

### 全体の流れ
- `ScreenFx` が後処理を受け持つ。効果が出ていないフレームは、これまでどおりシーンを画面へ直接描く（追加の負荷なし）。
- 効果が出ている間だけ、次の順に描く。
  1. シーンを、画面と同じ大きさのレンダーターゲット（sRGB、MSAA 4）へ描く
  2. 全画面の板に効果のシェーダーを掛け、履歴用のターゲット（2枚を交互に使う）へ描く
  3. 履歴用のターゲットを画面へ写す
- 履歴（前のフレームの出力）は、データモッシュの「前の映像が残る」に使う。効果の最初のフレームは履歴が古いので使わない（`uFresh`）。
- 光の閃きは 3 の「画面へ写す」ときに足し、履歴には入れない（履歴に入れると、データモッシュで前のフレームを読むたびに明るさが積み重なり、画面が白く飛ぶ。実装時に確認）。
- 起動時に `warmUp` でシェーダーをコンパイルし、ターゲットを確保しておく（NFR-FEEL-02）。
- シーンのシェーダーは描き先で変わる（画面へ描くときは ACES のトーンマッピングと sRGB の出力、レンダーターゲットへ描くときはどちらもなし。three の仕様）。そのため、`GameView.warmUp` で、シーンのすべての見た目を「後処理のターゲット」と「画面」の2つの描き先で準備する（`render/scene/warmUp.ts` の `warmUpScene`）。
  - `renderer.compile` だけでは、ドライバーがシェーダーの仕上げを最初に描くときまで遅らせることがあり、three もそのとき初めて仕上がりを確かめて待つ（実測：ソフトウェア描画で、最初の画面効果のフレームが約 1.2 秒止まった）。そのため、compile の後に、隠れている見た目（集中線、炎など）を表示し、視錐台の外も省かずに、各描き先へ実際に1回描く。終わったら表示と省略の設定、描き先を元に戻す。画面へ描いた分は、同じフレームの本来の描画で上書きされる。
  - compile で新しいシェーダーが1つもできなかったとき（同じ材質で作り直しただけのとき。リトライなど）は、描く手間を省く。
  - 後処理のシェーダーも同じく、効果の板を履歴のターゲットへ、写す板を画面へ、実際に1回描いて仕上げる（`ScreenFx.warmUp`。準備で汚れた履歴は次の効果の最初のフレームで使わない）。
- `GameView` は、ステージ（道と地面）や配置物を作り直したら「準備し直す」印を付け、次の `draw` で描く前に準備する（起動直後の最初の描画と、カウントダウンの最初。プレイ中には起きない）。
- 効果の時間は描画フレームの実時間（`frameDt`）で数える。スロー（REQ-FEEL-02）で長引かない。

### 効果の強さ（`screenFxState.ts`、純粋）
状態は残り時間だけ持つ。`trigger*` で時間をセットし、`stepScreenFx(state, dt)` で減らす。`p = 残り時間 / 長さ`（1→0）。
| 値 | 式 | 意味 |
|---|---|---|
| `mosh` | `p^0.8` | データモッシュの強さ |
| `flash` | `p^1.5` | 光の閃きの強さ |
| `riso` | `crashStrength × p` | リソグラフ風の混ざり具合（すぐ戻り始める） |
| `sort` | `crashStrength × p^2` | ピクセルソートの強さ（先に消える） |
| `active` | いずれかが 0 より大きい | 後処理を通すか |

ひと伸びが終わるまでの弱めの効果（REQ-FEEL-11）：状態に `sustain`（0..1）を持つ。毎フレーム、描画が sim から目標を作り（ひと伸びを待っている間 `surgeTimer > 0` と保っている間 `surgeHold > 0` は 1、戻っている間は `surgeSpeed / feel.surgeSpeed`、それ以外は 0）、`sustain` を時定数 `vfx.surgeFxFade` で近づける。`mosh = max(p^0.8, surgeFxLevel × sustain)`、`flash = max(p^1.5, surgeFxLevel × sustain)`。強い効果は今までどおり薄れていき、`surgeFxLevel` まで下がったところからは弱めの効果が残る。ひと伸びの上乗せが消えるのに合わせて弱まる。衝突やゴールでひと伸びが消えたら、`surgeFxFade` で消える

かすめた側（`nearMissSide`）：障害物の x がソリの x 以上なら右（+1）、それ以外は左（−1）。続けてニアミスしたら、最後の側にする。

### 端ほど強くする（2026-12-04 追加）
- 画面の中心からの距離 `d = |(uv − 0.5) × 2|`（辺の中央で 1、角で約 1.41）から、強さの倍率を求める（`edgeMask`、純粋な関数とシェーダーの両方に同じ式）。
  `mask = centerStrength + (1 − centerStrength) × smoothstep(edgeInner, edgeOuter, d)`
- データモッシュは、ブロックを崩す確率と流れる量に `mask` を掛ける。リソグラフとピクセルソートは、元の映像と混ぜる割合に `mask` を掛ける。
- 光の閃きは、もともと縁だけに出るので掛けない。

### シェーダー（`screenFxShader.ts`）
シーンのターゲットは sRGB で、読むと線形の色になる。効果は見た目の明るさで扱いたいので、読んだ直後に sRGB へ戻し、そのまま画面へ書く。
1. **データモッシュ**（`uMosh`）：画面を `moshBlock` px のブロックに分け、ブロックごと・時間の区切りごとに乱数を引く。
   - 動きのベクトル：消失点（ソリの 60m 先を画面に投影した点）から外向き × 乱数 × `moshFlow`
   - 乱数が `1 − uMosh × 0.85` を超えたブロックは、前のフレームの出力を動きのベクトルだけずらして読む（崩れながら残る）。ほかは今のフレーム
   - ずらしたブロックには少し色ずれを足す
2. **光の閃き**（`uFlash`、`uSide`。画面へ写すパスで掛ける）：かすめた側の縁に向かって強くなるシアンの光と、消失点から放射状に外へ流れる細い光の筋（かすめた側の半分だけ）を足す
3. **ピクセルソート**（`uSort`）：行を 2〜6 px ごとの帯に分け、帯ごとに乱数で対象を選ぶ。対象の帯では、左へ `sortLength`（画面幅の割合）まで 12 点を読み、帯ごとに「最も暗い色」か「明るさが `sortThreshold` を超える中で最も明るい色」に置き換える（色が右へ流れる筋になる。明るい雪景色では、暗い家や電柱の筋が目立つ）
4. **リソグラフ**（`uRiso`）：色からピンク（#ff48b0）と青（#0078bf）の2色のインクの濃さを求め（明るい雪景色でもインクが乗るようコントラストを上げ、ピンクは明るいところにも薄く乗せる）、角度を変えた網点（`risoDot` px）にする。インクごとに `risoShift` px ずらし（版ずれ）、紙の色に乗算し、粒状のノイズを足す。元の色と `uRiso` で混ぜる

### 道の端（REQ-FEEL-13）
- ソリは目標の横位置へ減速しながら近づくので、端に着くときの横速度はほぼ 0 になる（実測 0.3 m/s）。そのため「端より先への操作の量」で判定する。
- `GameSim.step` の 2 と 3 の間で、この入力をそのまま足した目標横位置（端で切る前）を求め、端を超えた量を、超えた側の「押し込み量」に足す。反対向きの操作が来たら押し込み量を 0 に戻す。
- ソリを進めたあと、押し込み量が `feel.scrapeMinPush` 以上で、ソリがその側の端から `feel.scrapeEdgeZone` 以内にいて、前回から `feel.scrapeInterval`（実時間）が過ぎていれば、`scrape { side, push }` イベントを出し、押し込み量を 0 に戻す。
- 速度・コンボには触れない。ゴール後は操作がないので出ない。
- 演出：
  - `Sparks`：Points 1つ（最大 96 粒、オレンジ。明るい雪の上で白く飛ばないよう、加算ではなく通常の合成）。ソリのその側の下から `vfx.sparkCount` 粒を、道の内側と上へ跳ね返るように出す（外側は塀や生け垣で隠れる）。前へはソリより少し遅く進むので後ろへ流れて見える。リングバッファで、毎フレームの生成はなし
  - `EdgeGlow`（DOM）：画面のその側の縁（幅 10%）にオレンジの光を CSS アニメーションで 0.35 秒出す（最初の不透明度 0.6。火花を隠さない。後処理は使わない）
  - 揺れ 0.12（`eventFeedback` の表に追加）。文字表示と振動はなし
  - 火花の材質は半透明（`transparent`）にする。深度を書かない粒を不透明のパスで描くと、手前から順に描くため、あとから描く道に上書きされて見えなくなる（実装時に確認）
- 衝突の効果は、オーナーの指摘（「衝突時のエフェクトが過剰」）で弱めた（2026-12-04）。長さ 0.55 → 0.3 秒、最大の強さ 1 → 0.5（`crashStrength`）、しばらく保つのをやめてすぐ戻り始める、筋の長さ 0.18 → 0.1、版ずれ 3 → 2px。
- ニアミス（NICE!）の文字表示は、3.24 秒かけて消える（ほかの文字表示 0.8 秒の 1.5 × 1.8 × 1.5 倍。`styles.css` の `.pop-nice`）。
- ニアミスの 3D 残像（`render/fx/Afterimage.ts`）：起動時に `player.sled` のクローンを「寿命のあいだに置く数＋1」体（今の値で 5 体。半透明シアンの `MeshBasicMaterial`、明るい雪の上でも見える通常合成、`depthWrite: false`）をリングバッファとして確保し、毎フレームの生成はしない。ニアミスから `vfx.nearMissDuration`（実時間）の間、`vfx.afterimageInterval` ごとにプレイヤーソリのワールド位置・回転をスタンプし、`vfx.afterimageLife` かけて不透明度 `vfx.afterimageOpacity → 0` にフェードアウトさせる。
- 開発ビルドでは lil-gui の `vfx` フォルダーで調整値を変え、ボタンで各効果だけを出せる（`App.previewScreenFx`）。

### イベントの演出の表（追加分）
| イベント | 文字 | 揺れ | 振動 | 画面効果 |
|---|---|---|---|---|
| nearMiss | （変更なし） | 0.15 | — | データモッシュ＋光の閃き |
| crash | （変更なし） | 0.7 | 60ms | リソグラフ＋ピクセルソート |
| scrape | — | 0.12 | — | 火花＋縁の光 |

### 調整値（tuning の `vfx` セクションと `feel` の追加分）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `feel.scrapeMinPush` | 0.3 | m | 道の端の効果を出す、端より先への操作の量 |
| `feel.scrapeEdgeZone` | 0.25 | m | 端からこの距離以内なら「端にいる」とみなす |
| `feel.scrapeInterval` | 0.3 | s | 道の端の効果の最短の間隔 |
| `vfx.nearMissDuration` | 1.62 | s | データモッシュの長さ |
| `vfx.flashDuration` | 1.8225 | s | 光の閃きの長さ |
| `vfx.surgeFxLevel` | 0.35 | — | 強い効果が薄れたあと、ひと伸びが終わるまで保つ弱めの効果の強さ（データモッシュと光の閃き） |
| `vfx.surgeFxFade` | 0.15 | s | 弱めの効果が目標へ近づく時定数（ひと伸びが衝突で消えたときに急に切れないように） |
| `vfx.crashDuration` | 0.3 | s | リソグラフ＋ピクセルソートの長さ |
| `vfx.crashStrength` | 0.5 | 0..1 | リソグラフ＋ピクセルソートの最大の強さ（元の映像と混ぜる割合。画面の端での値） |
| `vfx.centerStrength` | 0.1 | 0..1 | 画面の中央での効果の倍率（データモッシュ、リソグラフ、ピクセルソート） |
| `vfx.edgeInner` | 0.25 | 中心からの距離（辺で 1） | ここより内側は `centerStrength` のまま |
| `vfx.edgeOuter` | 0.95 | 中心からの距離（辺で 1） | ここより外側は倍率 1 |
| `vfx.moshBlock` | 24 | CSS px | データモッシュのブロックの大きさ |
| `vfx.moshFlow` | 0.06 | 画面の割合 | 1フレームでブロックが流れる量の最大 |
| `vfx.flashStrength` | 0.9 | — | 光の閃きの明るさ |
| `vfx.risoDot` | 5 | CSS px | 網点の間隔 |
| `vfx.risoShift` | 2 | CSS px | 版ずれの量 |
| `vfx.sortLength` | 0.1 | 画面幅の割合 | ピクセルソートの筋の長さの最大 |
| `vfx.sortThreshold` | 0.62 | 明るさ 0..1 | ピクセルソートで流す明るさの下限 |
| `vfx.sparkCount` | 28 | 粒 | 1回に出す火花の数 |
| `vfx.afterimageInterval` | 0.09 | s | ニアミスの 3D 残像を置く間隔（実時間） |
| `vfx.afterimageLife` | 0.32 | s | 残像1体が消えるまでの時間（実時間） |
| `vfx.afterimageOpacity` | 0.45 | — | 残像の最初の不透明度 |
| `vfx.afterimageColor` | 0x22c8ff | 色 | 残像の色（明るい雪の上でも見えるシアン） |

## 調整値（tuning の `feel` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `feel.nearMissDodgeTime` | 0.35 | s | 障害物の前端に到達する何秒前以内で衝突進路にいたかをニアミス対象とするか |
| `feel.nearMissGauge` | 0.2 | 割合 | ニアミスで増えるゲージ |
| `feel.fuelGauge` | 0.35 | 割合 | 燃料で増えるゲージ |
| `feel.slowScale` | 0.45 | 倍 | スロー中の時間の進み |
| `feel.slowDuration` | 0.486 | s | スローの長さ（実時間） |
| `feel.slowCooldown` | 1.0 | s | 次のスローまでの間隔 |
| `feel.slowRampIn` | 0.22 | 割合 | スローの入り（1 → slowScale）にかける割合（スローの長さに対して） |
| `feel.slowRampOutStart` | 0.55 | 進行度 | スローの抜け（slowScale → 1）を始める進行度 |
| `feel.boostDuration` | 3.0 | s | ブーストの長さ |
| `feel.boostCruiseMultiplier` | 1.35 | 倍 | ブースト中の巡航速度の倍率 |
| `feel.boostKick` | 10 | m/s | ブースト発動時に上乗せする速度 |
| `feel.jumpVelocity` | 10 | m/s | ジャンプの初速 |
| `feel.gravity` | 22 | m/s² | 重力 |
| `feel.spinSpeed` | 8 | rad/s | トリックの回転の速さ |
| `feel.padBoost` | 12 | m/s | 加速パネルで上乗せする速度 |
| `feel.surgeSpeed` | 10 | m/s | ニアミスの後のひと伸びで一気に上乗せする速度 |
| `feel.surgeHold` | 0.35 | s | ひと伸びの上乗せを保つ時間（実時間） |
| `feel.surgeTau` | 0.25 | s | 保った後、上乗せが戻る速さ（時定数） |
| `feel.surgeFovKick` | 8 | 度 | ひと伸びの瞬間に一気に広げる視野角 |
| `score.coin` / `score.nearMiss` / `score.smash` / `score.trickBase` | 50 / 200 / 100 / 500 | 点 | 基本の得点 |
| `score.comboTimeout` | 2.5 | s | コンボの継続時間 |
| `score.comboStep` / `score.comboMaxSteps` / `score.comboStepBonus` | 5 / 4 / 0.5 | — | 倍率：5コンボごとに +0.5、最大 3.0 |

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-FEEL-01 | unit | 直前（0.35 秒以内）に衝突進路から避け切れる十分な横入力が入った瞬間に手前で nearMiss。遅すぎて避け切れない入力・最初から横を通過・早すぎる回避・衝突・空中 → なし。ニアミスのあと同じ障害物に衝突 → そのニアミスの得点・回数・ゲージが取り消される。ブースト中の破壊では取り消さない |
| REQ-FEEL-02 | unit | nearMiss で timeScale が下がり、元に戻る。クールダウン中は再発しない |
| REQ-FEEL-03 | unit | コンボが増え、倍率が掛かる。時間切れと衝突で 0 |
| REQ-FEEL-04, 05 | unit | ゲージ満タンでブースト。ブースト中は衝突で減速せず smash。時間で終わる |
| REQ-FEEL-06 | unit | ジャンプ台で跳び、着地する。空中で低い障害物を越える |
| REQ-FEEL-07 | unit | 空中で回転し、フリックで向きが変わる。着地でトリック得点 |
| REQ-FEEL-08 | unit | 加速パネルで速度が上がり、その後戻る |
| REQ-FEEL-09 | unit | intensity 関数が速度に対して単調、ブーストで強くなる |
| REQ-FEEL-10 | unit | eventFeedback の対応表 |
| NFR-FEEL-01 | manual | デバッグ表示 |
| REQ-FEEL-11, 12 | unit | edgeMask：中央で centerStrength、辺と角で 1、外へ向かって弱まらない |
| REQ-FEEL-11, 12 | unit | screenFxState：trigger で強さが 1 になり、実時間で 0 へ減り、active が切れる。かすめた側の判定 |
| REQ-FEEL-13 | unit | 端へ押し込むと scrape、端にいなければ着いたときに出る、押し込みが足りない・反対へ操作したら出ない、間隔より短くは繰り返さない、速度は変わらない |
| REQ-FEEL-10〜13 | unit | eventFeedback の scrape |
| REQ-FEEL-14 | unit | ニアミスの画面効果が終わるまでは上乗せなし、終わるとその1ステップで速度が上がり、保つ時間の間は保ち、その後短い時間で戻る、続けてのニアミスで1回だけ、衝突で消える、ゴール後は出ない、surge イベント。eventFeedback の surge。kickFov で視野角が一気に広がり、なめらかに戻る。集中線が surging で強くなる |
| NFR-FEEL-02 | unit / e2e / manual | unit：`warmUpScene` が後処理のターゲットと画面の両方で準備して実際に描き（隠れた見た目も）、新しいシェーダーがなければ描かず、描き先と表示の設定を元に戻す。e2e：flow.spec で、起動時の準備でコンソールエラーが出ず、プレイ中に新しいシェーダーを作らない（WebGL の linkProgram を数える）。実機の FPS と、最初の演出で止まらないこと |
