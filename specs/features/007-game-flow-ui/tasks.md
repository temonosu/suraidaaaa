---
id: 007-game-flow-ui
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-06
---

# 007 ゲームフロー・UI — タスク

## 実装
- [x] T-FLOW-01 `flow.ts`（状態遷移）と tuning の `flow` セクション (REQ-FLOW-01, REQ-FLOW-02, REQ-FLOW-04, REQ-FLOW-07, REQ-FLOW-09)
- [x] T-FLOW-02 `finalScore.ts` と `storage.ts` (REQ-FLOW-05, REQ-FLOW-08)
- [x] T-FLOW-03 HUD、タイトル、カウントダウン、ゴール、リザルト、一時停止の画面 (REQ-FLOW-01, REQ-FLOW-03, REQ-FLOW-06, NFR-FLOW-01)
- [x] T-FLOW-06 ワイプのカメラを坂・起伏・バンクに合わせ、乗り手の頭を追って顔を大きく映す。単体テスト (REQ-FLOW-11)
- [x] T-FLOW-05 ワイプ：`WipeFrame`、`Wipe`（レイヤー、カメラ、描画）、`App` と `GameView` の受け渡し、tuning の `wipe` (REQ-FLOW-11)
- [x] T-FLOW-04 `App` で sim・描画・UI・入力をつなぎ、main.ts をデモシーンからゲームに切り替える。テスト用ステージ (REQ-FLOW-01〜10)
- [ ] T-FLOW-07 すぐ反応するボタン（`tapButton`）、flow の `press`、リザルトと一時停止のボタン (REQ-FLOW-06, REQ-FLOW-07, REQ-FLOW-09, REQ-FLOW-10) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-FLOW-08 難易度（`applyDifficulty`、tuning の `difficulty`）、難易度ごとの自己ベスト、`GameView.useStage` の作り直しの省略 (REQ-FLOW-08, REQ-FLOW-12) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-FLOW-09 タイトルのメニュー（ステージ→難易度）、`AppDeps.stages` (REQ-FLOW-01) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-FLOW-13 四つん這いの乗り手 4 人（`CRAWL`、`TitleRiders`、tuning の `title`） (REQ-FLOW-01) — 🔒 claude@claude/gallant-davinci-larg6o

## テスト
- [x] T-FLOW-10 flow、finalScore、storage の単体テスト (REQ-FLOW-02, REQ-FLOW-04, REQ-FLOW-05, REQ-FLOW-07, REQ-FLOW-08, REQ-FLOW-09)
- [x] T-FLOW-12 ワイプの単体テストと E2E (REQ-FLOW-11)
- [x] T-FLOW-11 E2E：タイトル → カウントダウン → プレイ → ゴール → リザルト → リトライ／タイトル (REQ-FLOW-01〜04, REQ-FLOW-06, REQ-FLOW-07, REQ-FLOW-10)
- [ ] T-FLOW-14 単体テスト（flow の press、ボタン、難易度、保存キー）と E2E の更新（ボタンで選んで始め、リザルトはボタンとスワイプ） (REQ-FLOW-01, REQ-FLOW-07, REQ-FLOW-08, REQ-FLOW-10, REQ-FLOW-12) — 🔒 claude@claude/gallant-davinci-larg6o

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 文字が読める | NFR-FLOW-01 | iPhone / Android | | |
| 一時停止と再開（アプリ切り替え） | REQ-FLOW-09 | iPhone / Android | | |
| ワイプの大きさ・位置・映り方が邪魔にならず、楽しい。フレームレートが落ちない | REQ-FLOW-11 | iPhone / Android | | |

## 完了条件
- [x] すべてのタスクが完了している
- [x] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ

### 2026-12-04 claude@claude/gallant-davinci-larg6o
- 完了: T-FLOW-01〜04、T-FLOW-10、T-FLOW-11（単体テストと E2E。E2E は縦画面と PC で、テスト用ステージのタイトル→リザルト→リトライ→タイトルを通す）
- 次にやること: 実機での手動検証（NFR-FLOW-01、REQ-FLOW-09）

### 2026-12-05 claude@claude/gallant-davinci-larg6o（ワイプ）
- 完了: T-FLOW-05, T-FLOW-12（REQ-FLOW-11）
- 左上に、乗り手とソリを前から映すワイプ。同じ renderer で、画面を描いたあとに枠の内側だけへシザーで描く。three のレイヤー 1 に、ソリ周り・空・山・光源だけを入れる（建物・配置物は描かない）
- 位置は HUD の上段とコンボの行の下（上 86px）。上段のすぐ下では、長いコンボの文字と重なったため
- カメラの値は画面写真で比べて決めた（fov 38、距離 2.8m、高さ 1.25m、見る高さ 0.45m）。開発ビルドの lil-gui に `wipe` フォルダー
- 手動検証が必要: 実機でワイプの大きさ・位置・映り方と、フレームレートが落ちないこと


### 2026-12-05 claude@claude/gallant-davinci-larg6o（ワイプのカメラ）
- 完了: T-FLOW-06（REQ-FLOW-11）
- カメラをソリの「坂の向き」（道の向き・勾配と起伏の傾き・バンク）の空間に置き、上の向きも合わせる。上り坂でカメラが雪にめり込んでいた
- 速いときに乗り手が映らなくなっていた原因：カメラの位置をワールドでなめらかに追っていたため、速さ × 時定数（40 m/s で約 2.4m）だけ遅れ、ソリの横や後ろに回っていた。ソリに対する相対の位置でなめらかにするよう直した
- 顔：乗り手の頭の骨を見る点にし、視野角を狭くしてバストアップに（fov 14、高さ 1.0m、faceLift −0.02m）。画面写真で 5 通りを比べて決めた
- 手動検証が必要: 実機で、大きな起伏・ジャンプ・カーブのバンク中にワイプの顔が枠から外れないこと、狭い視野角での揺れが気にならないこと

### 2026-12-05 claude@claude/gallant-davinci-larg6o（テスト用ステージを短く）
- テスト用ステージ（`?stage=test`）を 400m から 150m に短くした（オーナーの指示「E2Eテスト長いから、1部区間走るだけでいいよ」）。カーブと下り坂は残した（011 design）
- 音の E2E の制限時間を 60 秒にした（読み込みを 2 回するので、ソフトウェア描画の環境では既定の 30 秒ぎりぎり）
