---
id: 006-game-feel
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner: claude@claude/gallant-davinci-larg6o
updated: 2026-12-04
---

# 006 爽快演出 — 設計

## 概要
ゲームの仕組み（ニアミス、コンボ、ブースト、ジャンプ、トリック、加速パネル、スロー）は sim の `GameSim` に足す。すべて固定ステップで決定的に動く。
見た目（集中線、炎、雪しぶき、文字表示、揺れ、振動）は、sim のイベントと状態を読む render・ui 側で作る。

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-FEEL-01 | `GameSim` の通過判定（`entity.minGap`、`entity.passed`） |
| REQ-FEEL-02 | `GameSim.timeScale`、`slowTimer`、`slowCooldown` |
| REQ-FEEL-03 | `sim/scoring/scoring.ts` の `addCombo`、`comboMultiplier` |
| REQ-FEEL-04, 05 | `GameSim` の `boostGauge`、`boostTime`、衝突時の分岐 |
| REQ-FEEL-06, 07 | `GameSim` の `y`、`vy`、`spin`、`spinDir` |
| REQ-FEEL-08 | ジャンプ台・加速パネルの判定（trigger） |
| REQ-FEEL-09 | `render/fx/intensity.ts`（純粋）、`SpeedLines`、`JetFlame`、`SnowSpray` |
| REQ-FEEL-10 | `render/fx/eventFeedback.ts`（純粋）、`ui/Popups.ts`、`ui/haptics.ts` |

## 状態の追加（GameSim）
```ts
y: number; vy: number; airborne: boolean;
spin: number; spinDir: -1 | 1;           // 回転角（rad）と向き
boostGauge: number;                       // 0..1
boostTime: number;                        // 残り時間（s）。0 なら非ブースト
timeScale: number; slowTimer: number; slowCooldown: number;
score: ScoreState;                        // points, combo, comboTimer, maxCombo, coins, fuels, nearMisses, tricks, smashes, crashes
```

## 1ステップの処理順（`GameSim.step(input, dt)`）
1. スロー：`simDt = dt * timeScale`。`slowTimer` と `slowCooldown` は実時間（dt）で減らす。
2. 空中ならフリックで `spinDir` を変える（フリックは 002 の横ダッシュにも使う）。
3. 巡航速度 = 区間の `cruiseSpeed` ×（ブースト中なら `boostCruiseMultiplier`）。`stepSled`（002）。
4. 縦の運動：空中なら `vy -= gravity * simDt; y += vy * simDt; spin += spinDir * spinSpeed * simDt`。`y ≤ 0` で着地 → トリック判定。
5. 当たり判定（005）。種類ごとの処理：
   - 障害物：ブースト中なら破壊（`smash` イベント、得点、コンボ）、そうでなければ衝突（減速、コンボ 0、`crash` イベント）
   - コイン・燃料：取得（005）。コインは得点とコンボ、燃料はゲージ
   - ジャンプ台（地上のとき）：`vy = jumpVelocity`、`airborne = true`、`spinDir = vx の向き（0 なら 1）`、`jump` イベント
   - 加速パネル（地上のとき）：`speed += padBoost`、`boostPad` イベント
   - ゴール：007
6. ニアミス：前後方向で重なっている障害物について `minGap = min(minGap, |x - ex| - (sledHalfW + halfW))` を記録。ソリの後端が障害物の前端を越えたら `passed`。そのとき `!hit && 0 ≤ minGap < nearMissGap && 重なっている間ずっと地上` なら `nearMiss` イベント、得点、ゲージ、スロー開始（クールダウン中でなければ）。
7. ゲージ：`boostGauge ≥ 1` かつ非ブーストなら `boostTime = boostDuration`、`speed += boostKick`、`boost` イベント。ブースト中は `boostGauge = boostTime / boostDuration`。
8. コンボの継続時間を `simDt` で減らし、0 になったらコンボを 0 にする。

## 得点（`sim/scoring/scoring.ts`）
```
comboMultiplier(combo) = 1 + min(floor(combo / comboStep), comboMaxSteps) * comboStepBonus   // 1.0 〜 3.0
addScore(score, base, kind)：points += round(base * comboMultiplier(combo))。コンボの対象なら combo++、comboTimer = comboTimeout
トリック得点 = trickBase * max(1, round(|spin| / 2π))
```

## 演出（render / ui）
- `intensity.ts`（純粋）：`speedLineIntensity(speed, boosting)`、`flameScale(speed, boosting, t)`、`sprayRate(speed, airborne)`。
- `SpeedLines`：カメラの子として、画面の外周から中心へ伸びる線分を 48 本（LineSegments 1つ、加算合成）。毎フレーム頂点を更新する。
- `JetFlame`：ジェットの後ろに発光する円錐を2つ（マテリアル1つ）。長さを `flameScale` で変え、ちらつかせる。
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
- `Popups`（DOM）：`#ui` の上部中央に文字を出し、CSS アニメーションで 0.8 秒で消す。要素は 6 個を使い回す。
- `haptics.ts`：`navigator.vibrate` があるときだけ呼ぶ（iOS Safari にはない）。
- ソリの見た目：`y` と `spin` を反映。002 の傾き（REQ-SLED-19）もここで掛ける。

## 実装時の補足（2026-12-04）
- イベントは `crash`、`pickup`（得点つき）、`smash`、`nearMiss`、`boost`、`boostEnd`、`jump`、`land`、`trick`、`boostPad`、`goal`。文字表示に使うため、得点が加わるイベントには加えた得点（倍率込み）を持たせた。
- ニアミスの対象外の印として、重なっている間に一度でも空中にいた障害物は `minGap = -1` にする。
- 倍率は、得点を加える **前の** コンボ数で決める（5 コンボ目の得点は 1.0 倍、6 コンボ目から 1.5 倍）。
- トリックの回転数は `round(|spin| / 2π)`、最低 1。ジャンプ台の初速と重力の初期値では空中時間が約 0.9 秒で、ほぼ 1 回転になる。
- ブーストはゴール後には発動しない。ブースト中はニアミスと燃料でゲージを増やさない（ゲージは残り時間を表す）。
- ジェット炎は、明るい雪景色で白飛びしないよう、加算合成ではなく通常の半透明にした（通常はオレンジ、ブースト中は水色）。雪しぶきの粒は 0.07m、寿命 0.4 秒。
- 集中線・炎・雪しぶきの強さは、速度 25〜65 m/s の範囲で 0 から最大まで変える（`intensity.ts` の定数。実機で調整する）。
- ソリの傾き（002 REQ-SLED-19）は `render/game/sledPose.ts` の `sledTilt`（純粋）で計算し、`SledView` で、ヨー＋トリックの回転、ロールの順に掛ける。

## 調整値（tuning の `feel` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `feel.nearMissGap` | 0.6 | m | ニアミスとみなす隙間 |
| `feel.nearMissGauge` | 0.2 | 割合 | ニアミスで増えるゲージ |
| `feel.fuelGauge` | 0.35 | 割合 | 燃料で増えるゲージ |
| `feel.slowScale` | 0.45 | 倍 | スロー中の時間の進み |
| `feel.slowDuration` | 0.12 | s | スローの長さ（実時間） |
| `feel.slowCooldown` | 1.0 | s | 次のスローまでの間隔 |
| `feel.boostDuration` | 3.0 | s | ブーストの長さ |
| `feel.boostCruiseMultiplier` | 1.35 | 倍 | ブースト中の巡航速度の倍率 |
| `feel.boostKick` | 10 | m/s | ブースト発動時に上乗せする速度 |
| `feel.jumpVelocity` | 10 | m/s | ジャンプの初速 |
| `feel.gravity` | 22 | m/s² | 重力 |
| `feel.spinSpeed` | 8 | rad/s | トリックの回転の速さ |
| `feel.padBoost` | 12 | m/s | 加速パネルで上乗せする速度 |
| `score.coin` / `score.nearMiss` / `score.smash` / `score.trickBase` | 50 / 200 / 100 / 500 | 点 | 基本の得点 |
| `score.comboTimeout` | 2.5 | s | コンボの継続時間 |
| `score.comboStep` / `score.comboMaxSteps` / `score.comboStepBonus` | 5 / 4 / 0.5 | — | 倍率：5コンボごとに +0.5、最大 3.0 |

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-FEEL-01 | unit | すれすれで通過 → nearMiss。離れて通過・衝突・空中 → なし |
| REQ-FEEL-02 | unit | nearMiss で timeScale が下がり、元に戻る。クールダウン中は再発しない |
| REQ-FEEL-03 | unit | コンボが増え、倍率が掛かる。時間切れと衝突で 0 |
| REQ-FEEL-04, 05 | unit | ゲージ満タンでブースト。ブースト中は衝突で減速せず smash。時間で終わる |
| REQ-FEEL-06 | unit | ジャンプ台で跳び、着地する。空中で低い障害物を越える |
| REQ-FEEL-07 | unit | 空中で回転し、フリックで向きが変わる。着地でトリック得点 |
| REQ-FEEL-08 | unit | 加速パネルで速度が上がり、その後戻る |
| REQ-FEEL-09 | unit | intensity 関数が速度に対して単調、ブーストで強くなる |
| REQ-FEEL-10 | unit | eventFeedback の対応表 |
| NFR-FEEL-01 | manual | デバッグ表示 |
