---
id: 006-game-feel
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
updated: 2026-12-06
---

# 006 爽快演出 — タスク

## 実装
- [x] T-FEEL-01 tuning の `feel`・`score` セクションと `scoring.ts`（得点、コンボ、倍率） (REQ-FEEL-03)
- [x] T-FEEL-02 GameSim にニアミス、スロー、ブースト、ジャンプ、トリック、加速パネルを追加 (REQ-FEEL-01, REQ-FEEL-02, REQ-FEEL-04〜08)
- [x] T-FEEL-03 `intensity.ts`、SpeedLines、JetFlame、SnowSpray、ソリの見た目（高さ、回転、傾き） (REQ-FEEL-09)
- [x] T-FEEL-04 `eventFeedback.ts`、Popups、haptics、カメラの揺れの接続 (REQ-FEEL-10)
- [x] T-FEEL-05 tuning の `vfx` セクションと `feel` の追加分、GameSim の `scrape` イベント (REQ-FEEL-13)
- [x] T-FEEL-06 `screenFxState.ts`、`screenFxShader.ts`、`ScreenFx`（後処理、warmUp）と描画への接続 (REQ-FEEL-11, REQ-FEEL-12, NFR-FEEL-02)
- [x] T-FEEL-07 `Sparks`、`EdgeGlow`、eventFeedback の scrape (REQ-FEEL-13)
- [x] T-FEEL-08 `warmUpScene`、`GameView.warmUp`（シーンを後処理のターゲットと画面の両方で準備して実際に描く、作り直したら準備し直す） (NFR-FEEL-02)
- [x] T-FEEL-09 ニアミスの演出の長さを 1.5 倍（調整値、NICE! の文字表示）、ニアミスの後のひと伸び（`surgeTimer`、`surgeSpeed`） (REQ-FEEL-02, REQ-FEEL-10, REQ-FEEL-11, REQ-FEEL-14)
- [x] T-FEEL-15 ニアミスの演出をさらに 1.8 倍、ひと伸びを一気に（保つ時間、surge イベント、視野角の一気の広がり、集中線、揺れ） (REQ-FEEL-14, REQ-CAM-03)
- [x] T-FEEL-17 ソリを本番モデル（player.sled.glb）に差し替え、ジェット炎を多層のシェーダー（芯と衝撃波の菱形、乱流の噴煙、にじみ、火花の筋）で作り直す (REQ-FEEL-09)
- [x] T-FEEL-18 ニアミス判定を「直前（0.35 秒以内）の衝突進路からの横回避」へ変更（`feel.nearMissDodgeTime`、`Entity.threatened`、`GameSim.collide`） (REQ-FEEL-01)
- [x] T-FEEL-20 ニアミスのスムーズスロー（`slowTimeScale`）と 3D 残像（`Afterimage`）の実装と単体テスト (REQ-FEEL-02, REQ-FEEL-11)
- [x] T-FEEL-21 ニアミス発火タイミングを「通過後」から「ぶつかる手前の十分な回避入力の瞬間」へ変更（`canClearBeforeHit`、`Entity.nearMissed`、敵 NPC 同期、単体テスト） (REQ-FEEL-01, REQ-RIVAL-05)
- [x] T-FEEL-22 ニアミスのあと同じ障害物に衝突したら、そのニアミスの得点・回数・ゲージを取り消す（`entity.nearMissPoints`、`entity.nearMissGauge`、`hitObstacle`、単体テスト） (REQ-FEEL-01)
- [x] T-FEEL-23 ニアミスからひと伸びまでの演出を 1.5 倍（`feel.slowDuration`、`vfx.nearMissDuration`、`vfx.flashDuration`、`.pop-nice`）、残像の間隔 0.09 秒、画面効果をひと伸びが終わるまで弱めて続ける（`sustain`、`vfx.surgeFxLevel`、`vfx.surgeFxFade`）、単体テスト (REQ-FEEL-02, REQ-FEEL-10, REQ-FEEL-11, REQ-FEEL-14)

## テスト
- [x] T-FEEL-10 scoring と GameSim の演出まわりの単体テスト (REQ-FEEL-01〜08)
- [x] T-FEEL-11 intensity と eventFeedback の単体テスト (REQ-FEEL-09, REQ-FEEL-10)
- [x] T-FEEL-12 screenFxState と scrape の単体テスト (REQ-FEEL-11, REQ-FEEL-12, REQ-FEEL-13)
- [x] T-FEEL-13 `warmUpScene` の単体テストと、プレイ中に新しいシェーダーを作らない E2E (NFR-FEEL-02)
- [x] T-FEEL-14 ニアミスの後のひと伸びの単体テスト (REQ-FEEL-14)
- [x] T-FEEL-16 一気のひと伸び（保つ、surge イベント、kickFov、集中線）の単体テスト (REQ-FEEL-14, REQ-CAM-03)
- [x] T-FEEL-19 直前回避ニアミスと関連テスト（スロー・ひと伸び）の更新・追加 (REQ-FEEL-01, REQ-FEEL-02, REQ-FEEL-14)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 集中線・炎・雪しぶきでスピード感がある | REQ-FEEL-09 | iPhone / Android | | |
| 新しいソリのモデルと炎が噴射口に合っている。炎がきれいで、明るい雪の上でも白飛びしない。ブーストの青への切り替えが分かる | REQ-FEEL-09 | iPhone / Android | | |
| 文字表示・揺れ・振動が気持ちいい（うるさすぎない） | REQ-FEEL-10 | iPhone / Android | | |
| 演出を入れてもドローコール・FPS が保たれる | NFR-FEEL-01 | ミドルレンジのスマホ | | |
| ニアミスのデータモッシュと光の閃きが気持ちいい（見づらくない） | REQ-FEEL-11 | iPhone / Android | | |
| 衝突のリソグラフ＋ピクセルソートが分かりやすく、すぐ戻る | REQ-FEEL-12 | iPhone / Android | | |
| 道の端へ押し込むと火花と縁の光が出る（出すぎない） | REQ-FEEL-13 | iPhone / Android | | |
| 画面効果の間も FPS が落ちすぎない。最初の効果で止まらない | NFR-FEEL-02 | ミドルレンジのスマホ | | |
| ニアミスの演出の長さがちょうどよく、終わった後のひと伸びが気持ちいい（速すぎない） | REQ-FEEL-14 | iPhone / Android | | |
| 障害物にぶつかる進路から直前（0.35 秒以内）で横に避けると NICE! が出て、最初から横を走るだけでは出ない | REQ-FEEL-01 | iPhone / Android | | |

## 完了条件
- [x] すべてのタスクが完了している
- [x] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ

### 2026-12-04 claude@claude/gallant-davinci-larg6o
- 完了: T-FEEL-01〜04、T-FEEL-10、T-FEEL-11
- 次にやること: 実機での手動検証（REQ-FEEL-09、10、NFR-FEEL-01）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（画面効果）
- 完了: T-FEEL-05〜07、T-FEEL-12（REQ-FEEL-11〜13、NFR-FEEL-02）
- 確認: 開発サーバーでスクリーンショットを撮り、データモッシュ＋光の閃き、リソグラフ＋ピクセルソート、火花＋縁の光が出ることを確認（ソフトウェア描画のため FPS と動きは未確認）
- 次にやること: 実機での手動検証（上の表の REQ-FEEL-11〜13、NFR-FEEL-02）
- 気づいたこと: 道の端の塀（block-wall の本番モデル）が道にはみ出して、端にいるソリを隠すことがある（004 の背景の配置とモデルの大きさの問題。アセット側の作業で確認が必要）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（衝突の効果を弱める）
- オーナーの指摘「衝突時のエフェクトが過剰」による調整（REQ-FEEL-12）。長さ 0.55 → 0.3 秒、最大の強さ 0.5（`vfx.crashStrength` を追加）、すぐ戻り始める、筋の長さ 0.18 → 0.1、版ずれ 3 → 2px
- 手動検証が必要: 実機で、衝突が分かりつつ邪魔にならないか

### 2026-12-04 claude@claude/gallant-davinci-larg6o（効果を端ほど強く）
- オーナーの指示「画面端は今ぐらいの強さで、中央になるほど画面効果が弱まるように」による（REQ-FEEL-11、12 を変更）
- データモッシュ、リソグラフ、ピクセルソートに、画面の中心からの距離による倍率（`edgeMask`。中央 0.1 → 端 1）を掛けた。光の閃きはもともと縁だけ
- 手動検証が必要: 実機で、中央のソリと前方が見やすく、端の効果は十分か

### 2026-12-04 claude@claude/gallant-davinci-larg6o（演出の初回表示で止まる問題）
- 完了: T-FEEL-08、T-FEEL-13（NFR-FEEL-02）
- オーナーの指摘「各種演出が初めて表示される時画面が一瞬かたまります」による
- 原因（開発サーバーで WebGL の呼び出しと CPU を計測）：画面効果が初めて出たとき、シーンの全シェーダー（約 15 個）を後処理のターゲット用（トーンマッピングなし）に作り、仕上がりを待っていた（ソフトウェア描画で約 1.5 秒）。集中線も初めて出たときに作っていた。compile だけでは足りず、最初に描くときの仕上げ待ちで約 1.2 秒止まっていた
- 対応：`warmUpScene` で、隠れた見た目も含めたシーン全体を、後処理のターゲットと画面へ実際に1回描いて準備する。`ScreenFx.warmUp` も効果の板と写す板を実際に描く。道や配置物を作り直したら次の描画の前に準備し直す（新しいシェーダーがなければ描かない）
- 確認：計測で、プレイ中のシェーダーの作成が 0 回、最初のニアミス・衝突・道の端で長いフレームが出ないこと。E2E（flow.spec）で、プレイ中に linkProgram が呼ばれないことを確かめる
- 手動検証が必要: 実機で、最初のニアミス・衝突・ブースト・道の端の演出で止まらないこと（上の表の NFR-FEEL-02）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（ニアミスの演出 1.5 倍とひと伸び）
- 完了: T-FEEL-09、T-FEEL-14（REQ-FEEL-02、10、11、14）
- オーナーの指示「Niceのときの演出時間を1.5倍に。Niceをすると演出終了後、一瞬だけ一時的に少し加速するように」による
- 演出の長さ 1.5 倍：slowDuration 0.12 → 0.18、nearMissDuration 0.4 → 0.6、flashDuration 0.45 → 0.675、NICE! の文字表示 0.8 → 1.2 秒（`.pop-nice`）
- ひと伸び：画面効果が終わったとき（ニアミスから 0.675 秒、実時間）に +6 m/s（surgeSpeed）、時定数 0.3 秒（surgeTau）で戻る。続けてのニアミスでは最後の後に1回、衝突で消える、ゴール後は出ない。巡航速度へ戻る動きが減らした分は差し引く（巡航速度を下回らない）
- 調整パネルの vfx に slowDuration、surgeSpeed、surgeTau を追加
- 手動検証が必要: 実機で、演出の長さとひと伸びの気持ちよさ（強すぎ・弱すぎ）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（ニアミスの演出をさらに 1.8 倍、一気のひと伸び）
- 完了: T-FEEL-15、T-FEEL-16（REQ-FEEL-14、003 REQ-CAM-03）
- オーナーの指示「さらに演出時間を1.8倍に。加速は徐々に早くなるのではなく、一気に一時加速させる」による
- 演出の長さ ×1.8：slowDuration 0.324、nearMissDuration 1.08、flashDuration 1.215、NICE! の文字表示 2.16 秒
- 徐々に見えた原因：上乗せがすぐ減り始め、視野角も 0.35 秒の時定数でゆっくり追っていた
- 一気のひと伸び：+10 m/s を1ステップで上乗せし、0.35 秒保ってから 0.25 秒の時定数で戻す。同時に surge イベントで、視野角を 8 度一気に広げ（kickFov）、揺れ 0.2、集中線をブースト中の強さにする
- REQ-FEEL-02 のテストの2つ目の障害物を、長くなったスローの後（クールダウン中）に通る位置へ移した
- 手動検証が必要: 実機で、演出の長さと、ひと伸びが「一気に」感じられるか（強すぎ・視野角の広がりで酔わないか）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（ソリの本番モデルとジェット炎）
- オーナーの指示「ソリのモデルはこちらに差し替えて」「エンジンから出る火は添付コードを参考にして作り直して」による
- 完了: T-FEEL-17（REQ-FEEL-09）
- `public/assets/models/player.sled.glb`：渡されたモデルは前方が +Z だったので、根のノードに Y 軸まわり 180 度の回転を入れて前方を −Z にした（ほかは変えていない）。エンジン2基を含むので、仮の `player.jet` は置かない
- JetFlame：参考コードの多層の炎（芯の衝撃波の菱形、乱流の噴煙、にじみ、火花の筋）を、2回の描画にまとめて作り直した。`flameScale` を `flameThrust`・`flameLength` に置き換えた
- 012 の調整値：`snow.runnerOffset` 0.3→0.25（新しいモデルの滑走部）、`snow.stampOffset` 0.8→0.5（ソリの前の端）
- テスト: tests/unit/render/fx/fx.test.ts（REQ-FEEL-09）
- 手動検証が必要: 炎の見た目と明るさ（`COVER`、色）、乗り手（仮のカプセル）の座る位置 `RIDER_SEAT`、足元の影の大きさ、雪の跡の位置
- 気づいた仕様の問題: 当たり判定は箱 0.8×0.6×1.8 のまま（assets.md が正）。見た目の長さは 1.0m なので、前後に 0.4m ずつ見た目より大きい。変えるならオーナーの確認が要る

### 2026-12-05 antigravity@antigravity/006-near-miss-dodge（ニアミス条件を直前回避へ変更）
- オーナーの指示「ぶつかる位置からギリギリで横にズレて避けた時niceになるように」による（REQ-FEEL-01 を変更）
- 完了: T-FEEL-18、T-FEEL-19（REQ-FEEL-01、REQ-FEEL-02、REQ-FEEL-14）
- 変更内容:
  - `feel.nearMissGap`（0.6 m）を `feel.nearMissDodgeTime`（0.35 s）へ置き換え（`tuning.ts`・`design.md`・`debug/index.ts`）
  - `Entity.threatened` を追加し、`GameSim.collide` の先読み距離を `max(collision.lookAhead, speed * nearMissDodgeTime)` に拡大
  - 地上で障害物前端まで `nearMissDodgeTime` 以内に衝突する横幅にいた障害物について、衝突せず地上のまま通過したら `nearMiss` を発火（避けた後の横隙間の上限なし）
  - 単体テスト（`feel.test.ts`・`surge.test.ts`）を新仕様へ更新し、`npm run check`・`npm run trace` の通過を確認
- 手動検証が必要: 実機で、ぶつかる進路から直前（0.35 秒以内）で横へ避けたときに NICE! が出て気持ちいいか、最初から横を走るだけでは出ないか（`vfx` パネルの `nearMissDodgeTime` で調整可）

### 2026-12-06 antigravity@antigravity/006-nice-afterimage-smooth-slow
- オーナーの指示「Niceの時は残像がでるようにして。スロー演出がスムーズに始まって終わるようにして」による（REQ-FEEL-02, REQ-FEEL-11）
- 完了: T-FEEL-20
- 変更内容:
  - `slowTimeScale(remaining, duration, slowScale)` を追加し、スローの入り（最初の 22%）と抜け（残り 45%）を smoothstep で滑らかに補間するように変更
  - `src/render/fx/Afterimage.ts` を追加し、起動時に `player.sled` の半透明シアンクローン 8 体をプール。`nearMiss` 発生中に `0.035s` 間隔で軌跡へスタンプし、`0.32s` かけてフェードアウトする 3D 残像を実装（毎フレーム生成ゼロ、`warmUpScene` 対象）
  - 単体テスト（`feel.test.ts`・`fx.test.ts`）を更新・追加し、`npm run check`・`npm run trace`・`flow.spec.ts` 通過を確認
- 手動検証が必要: 実機で NICE! 時にシアン色のソリ残像がくっきり見え、スローの入り・抜けが滑らかで気持ちいいか

### 2026-12-06 antigravity@antigravity/006-nice-early-trigger
- オーナーの指示「今は避けてからniceがでる。ぶつかる手前で避けられるだけの十分な入力がされてればniceになる」による（REQ-FEEL-01, REQ-RIVAL-05）
- 完了: T-FEEL-21
- 変更内容:
  - `Entity.nearMissed` と純粋関数 `canClearBeforeHit` を追加
  - 障害物・敵 NPC の前端まで回避判定時間（0.35s）以内で衝突進路にあった状態から、目標横位置が衝突幅の外へ出ており、かつ現在の横速度・加減速性能で残り到達時間内に物理的に避け切れる入力が入った瞬間に、通過を待たず手前で即 `nearMiss` を発火するように変更（避ける反対側を `side` に渡す）
  - 単体テスト（`feel.test.ts`）に手前発火と遅すぎる入力での非発火テストを追加し、`npm run check`・`npm run trace` の通過を確認
- 手動検証が必要: 実機で、ぶつかる直前に横フリック／ステアした瞬間にすぐ NICE! とスロー・残像が始まる気持ちよさの確認

### 2026-12-06 claude@claude/gallant-davinci-larg6o
- PR #10 の取り込み後、直書きされていた調整値を `tuning.ts` へ移し、design.md の調整値表に追加した（AGENTS.md「調整値は tuning.ts だけに置く」）
  - スローの入り・抜け：`feel.slowRampIn`（0.22）、`feel.slowRampOutStart`（0.55）。`slowTimeScale(remaining, feel)` に変更
  - 3D 残像：`vfx.afterimageInterval`（0.035）、`vfx.afterimageLife`（0.32）、`vfx.afterimageOpacity`（0.45）、`vfx.afterimageColor`（0x22c8ff）
- 残像のプール数を固定の 8 から「寿命のあいだに置く数＋1」（今の値で 11）に変えた。8 だと寿命 0.32 秒のあいだに 9 体置くため、いちばん古い残像が消えきる直前に使い回されていた。見た目の差はほぼない
- 品質ゲート通過。E2E は 3D 残像が起動時の準備（warmUp）とプレイ中のシェーダー作成に関わるため実行

### 2026-12-06 claude@claude/gallant-davinci-larg6o（T-FEEL-22）
- 完了: T-FEEL-22（REQ-FEEL-01）。オーナーの指示「2でおねがい」による
- ニアミスを手前で出すようにした（T-FEEL-21）ため、避けたあとで切り返して同じ障害物にぶつかると、ニアミスと衝突の両方が起きていた。ニアミスで加えた得点と実際に増えたゲージを `Entity.nearMissPoints`・`nearMissGauge` に記録し、`hitObstacle` の衝突（ブースト中の破壊ではないとき）で取り消す
- 最大コンボ、スロー、画面効果、`nearMiss` イベントは取り消さない（出た演出は戻せない）。敵 NPC との接触では取り消さない
- 手動検証が必要: 実機で、避けてから戻ってぶつかったとき、スコアの表示が NICE! の分だけ減ること

### 2026-12-06 claude@claude/gallant-davinci-larg6o（T-FEEL-23）
- 完了: T-FEEL-23（REQ-FEEL-02, REQ-FEEL-10, REQ-FEEL-11, REQ-FEEL-14）。オーナーの指示「Niceで避ける時は専用のモーションを用意して。残像は0.09秒ごとの表示にする／加速が始まるまでの演出時間は全体的に1.5倍にする／Niceの画面効果は一時的な加速が終わるまで(ただし一時的加速では画面効果は弱め)」による
- ひと伸びまでの演出を 1.5 倍：`feel.slowDuration` 0.324→0.486、`vfx.nearMissDuration` 1.08→1.62、`vfx.flashDuration` 1.215→1.8225、NICE! の文字表示 2.16→3.24 秒。ひと伸びの開始も 1.215→1.8225 秒になる（`surgeTimer` が画面効果の長さを使うため）。残像を置く時間は `nearMissDuration` に合わせて伸びる
- 残像の間隔 `vfx.afterimageInterval` 0.035→0.09（プールは 5 体）
- 画面効果をひと伸びが終わるまで弱めて続ける：`ScreenFxState.sustain`、`surgeSustain`、`vfx.surgeFxLevel` 0.35、`vfx.surgeFxFade` 0.15
- 開発用の `previewScreenFx('nearMiss')` で、乗り手の回避の姿勢も出るようにした
- E2E は、調整値と画面効果の強さの計算（シェーダーは変えていない）の変更のため省略
- 手動検証が必要: 実機で、演出の長さとひと伸びの間の弱めの画面効果が気持ちよいか、長すぎないか
