---
id: 013-rival-npc
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
updated: 2026-12-06
---

# 013 敵 NPC（ライバルソリ） — タスク

## 実装
- [x] T-RIVAL-01 `tuning.ts` に `rival` セクションを追加、`events.ts` に `rivalBump` / `rivalSmash`（および `nearMiss.side`）を追加 (REQ-RIVAL-01, REQ-RIVAL-04, REQ-RIVAL-05)
- [x] T-RIVAL-02 `src/sim/rival/rival.ts`（初期配置・ラバーバンド速度調整・障害物回避・順位計算）と `GameSim` 統合（接触・直前回避ニアミス・最終順位） (REQ-RIVAL-01〜06)
- [x] T-RIVAL-03 `SledView` のカラーティント対応、`RivalView` 作成、`GameView`・`eventFeedback`・`screenFxState`・`audio/cues` への接続 (REQ-RIVAL-04, REQ-RIVAL-05, REQ-RIVAL-07)
- [x] T-RIVAL-04 HUD とリザルト画面への順位表示追加（`Hud.ts`, `GameScreens.ts`, `App.ts`, `styles.css`） (REQ-RIVAL-08)
- [x] T-RIVAL-06 敵 NPC の雪の跡（`SnowField` 複数トレイル対応・`fieldRows` 1024・`NearSnow` / `GameView` / `RivalView` 連携・単体テスト） (REQ-RIVAL-07)
- [x] T-RIVAL-07 敵 NPC 3 台の AI 個性（キワ攻め・安全後半型・ブロック型）とギミック連動・見た目反映・単体テスト (REQ-RIVAL-09)

## テスト
- [x] T-RIVAL-05 `tests/unit/sim/rival/rival.test.ts` で敵 NPC の配置・決定性・ラバーバンド・障害物回避・接触・直前回避ニアミス・順位計算・順位表示を検証 (REQ-RIVAL-01〜06, REQ-RIVAL-08)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 3 台の色違い敵ソリ＋乗り手＋炎＋影がコース上を走り、抜きつ抜かれつの競り合いになる | REQ-RIVAL-01, 02, 07 | iPhone / Android / PC | | |
| 接触時の軽い減速・横弾き、ブースト時の弾き飛ばし、直前回避の NICE! が気持ちいい | REQ-RIVAL-04, 05 | iPhone / Android / PC | | |
| 走行中 HUD の順位とリザルトの最終順位が見やすく正確 | REQ-RIVAL-08 | iPhone / Android / PC | | |
| 敵 NPC 3 台が増えても 60fps が維持される | NFR-RIVAL-01 | ミドルレンジのスマホ | | |

## 完了条件
- [x] すべてのタスクが完了している
- [x] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ

### 2026-12-05 antigravity@antigravity/013-rival-npc
- 完了: T-RIVAL-01〜05（REQ-RIVAL-01〜08）
- 実装内容:
  - 3 台の敵 NPC ソリ（シアン・ライム・マゼンタ）を純粋 sim（`src/sim/rival/rival.ts`）として実装し、`GameSim` へ統合
  - プレイヤーとの距離差に応じたラバーバンド速度調整、前方障害物の先読み回避、通常接触での軽い減速・横弾き（コンボ維持）、ブースト中の吹き飛ばし（`rivalSmash`）、直前回避での `nearMiss`（NICE!）を実装
  - `SledView` のカラーティント対応と `RivalView` を作成して `GameView` に接続
  - 走行中 HUD（`2/4`）とリザルト画面（`1位 / 4`）へ順位表示を追加
- 検証: `npm run check`（48 files / 338 tests）・`npm run trace`・`flow.spec.ts` 通過
- 手動検証が必要: 実機での敵 NPC の見た目・競り合い感・順位表示・60fps 維持

### 2026-12-06 antigravity@antigravity/013-rival-snow-tracks
- オーナーの指示「ライバルたちのソリも雪に跡をつけるようにして」による（REQ-RIVAL-07 を拡充）
- 完了: T-RIVAL-06（REQ-RIVAL-07）
- 変更内容:
  - `SnowField` を複数トレイル（プレイヤー＋敵 NPC）対応にし、`snow.fieldRows` を `512` → `1024`（輪の長さ約 41m）へ拡張して、プレイヤー後方 8m 〜 前方 26m の `NearSnow` 全域で両者の跡が同時に残るようにした
  - `GameView` から近傍かつ同じ道上の敵 NPC 位置を再利用配列で `NearSnow.update` へ渡し、`RivalView` も `NearSnow.depthUnder` で押し固めた雪の深さだけ沈んで描画されるようにした
  - 単体テスト（`tests/unit/render/snow/snowField.test.ts`）を追加し、`npm run check`・`npm run trace` の通過を確認
- 手動検証が必要: 実機で、前方や並走するライバルソリの後ろに雪の溝と盛り上がりがくっきり刻まれ、ソリが雪面から浮かずに走るか

### 2026-12-06 antigravity@antigravity/013-rival-snow-tracks-range
- オーナーの指摘「対戦相手の雪跡が画面外に出る前に消えたり、ある程度離れていると跡がつかなかったりしている」への修正（REQ-RIVAL-07）
- 変更内容:
  - `uSnowField`・`uFieldInfo`・`uFieldWindow` を `SnowUniforms` で共有し、`road`（遠くの道路）シェーダーでも圧雪の色と法線陰影を描くように変更（`NearSnow` 前後の外でもシームレスに跡が残る）
  - `snow.fieldRows` を `2048`、`snow.fieldCellS` を `0.06`（リング長 約 122.9m）へ拡張し、プレイヤー後方 18m（画面下端の外）を保護しつつ前方約 104m 先のライバルまで跡が途切れずに残るように調整
  - `GameView` のライバル跡収集範囲を後方 18m 〜 前方約 104m へ拡大
- 検証: `npm run check`（48 files / 339 tests）・`flow.spec.ts`（WebGL シェーダーエラーなし）通過

### 2026-12-06 antigravity@antigravity/013-rival-ai-personality
- オーナーの指示「Npcのaiに個性を出して」による（REQ-RIVAL-09 を追加）
- 完了: T-RIVAL-07（REQ-RIVAL-09）
- 変更内容:
  - 3 台の敵 NPC にそれぞれ異なる AI 個性（`daredevil`＝シアン／キワ攻め・アクロバット型、`cruiser`＝ライム／安全ライン・後半伸び型、`blocker`＝マゼンタ／アグレッシブ・ブロック型）を実装
  - 敵 NPC のジャンプ台（実際に跳んで回転）と加速パネル（一時加速＋青い炎）連動、およびブロック型の追い抜き抵抗ブーストを追加
  - `RivalView` で敵 NPC のブースト青炎と急旋回ドリフト／乗り手姿勢を 3D 描画に反映
  - 単体テスト（`tests/unit/sim/rival/rival.test.ts`）に `[REQ-RIVAL-09]` を追加し、`npm run check`・`npm run trace` 通過を確認
- 手動検証が必要: 実機で 3 台の走りの違い（シアンのキワ回避＆ジャンプ、ライムの安定＆後半伸び、マゼンタのブロック寄せ＆青炎ブースト）が視覚的にも手触りでも分かるか

### 2026-12-06 claude@claude/gallant-davinci-larg6o
- PR #9 の取り込み後、`src/sim/rival/rival.ts` と `RivalView.ts` に直書きされていた REQ-RIVAL-09 の調整値（`RIVAL_PROFILES`、ブースト量、ブロック・追い抜き抵抗ブーストの条件、加速パネル、急旋回の見た目）を `tuning.ts` の `rival` セクションへ移し、design.md の調整値表に追加した（AGENTS.md「調整値は tuning.ts だけに置く」）。値と挙動は変えていない
- PR #6 由来の直書きの値（吹き飛び中の速度 0.55 倍、横の追従ゲイン 5.5、回転速度など）はそのまま残っている
