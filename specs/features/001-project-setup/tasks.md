---
id: 001-project-setup
status: draft
owner:               # 執筆中の担当（例：claude@claude/002-design）。空なら誰も作業していない
updated: 2026-12-04
---

# 001 プロジェクト基盤 — タスク

<!--
- 上から順に実装すれば完成する順番で並べる
- 1タスクは1コミット程度の大きさにする
- 各タスクに対応する REQ / NFR を () で書く
- 完了したら [x] にする
- 着手するときは行末に「— 🔒 <エージェント名>@<ブランチ名>」を書いて push する。終わったら消す（AGENTS.md）
-->

## 実装
- [x] T-SETUP-01 package.json、.nvmrc、.gitignore、tsconfig.json、tsconfig.sim.json、vitest.config.ts を作り、依存を入れる (REQ-SETUP-03, REQ-SETUP-05)
- [x] T-SETUP-02 ESLint と Prettier を設定する。sim の import とグローバルを制限する (REQ-SETUP-04)
- [x] T-SETUP-03 index.html、styles.css、vite.config.ts（LAN 公開）を作る。ブラウザ操作の抑止、セーフエリア、横向きの案内、PC の縦長表示 (REQ-SETUP-01, REQ-SETUP-02, REQ-SETUP-10, REQ-SETUP-11, REQ-SETUP-12, REQ-SETUP-19)
- [x] T-SETUP-04 config/tuning.ts と config/assets.ts を作る (REQ-SETUP-14)
- [x] T-SETUP-05 core：fixedStepper、loop、webglSupport、browserGuards を作る (REQ-SETUP-10, REQ-SETUP-13)
- [x] T-SETUP-06 render：renderSize と createRenderer（リサイズ追従、ピクセル比の上限） (REQ-SETUP-09)
- [x] T-SETUP-07 仮アセット：placeholderSpecs、materials、buildPlaceholder (REQ-SETUP-15)
- [x] T-SETUP-08 ModelFactory と、モデル一覧を作る Vite プラグイン（virtual:model-manifest） (REQ-SETUP-16)
- [x] T-SETUP-09 DemoScene、ui/screens、main.ts を作り、起動完了の目印（data-ready）を立てる (REQ-SETUP-13, REQ-SETUP-17)
- [x] T-SETUP-10 debug：FPS とドローコール数の表示、lil-gui。開発ビルドだけで読み込む (REQ-SETUP-18)
- [x] T-SETUP-11 scripts/trace.ts と scripts/trace/lib.ts (REQ-SETUP-07)
- [x] T-SETUP-12 wrangler.jsonc、public/_headers、deploy スクリプト (REQ-SETUP-08)
- [x] T-SETUP-13 AGENTS.md のコマンド表を確定版にする

## テスト
- [x] T-SETUP-20 単体テスト：fixedStepper、webglSupport、renderSize、assets、buildPlaceholder、ModelFactory、trace、sim の境界 (REQ-SETUP-04, REQ-SETUP-07, REQ-SETUP-09, REQ-SETUP-13, REQ-SETUP-14, REQ-SETUP-15, REQ-SETUP-16)
- [x] T-SETUP-21 E2E テスト：smoke（縦画面での表示、エラーなし、リサイズ追従）、orientation（横向きの案内、PC の縦長表示） (REQ-SETUP-02, REQ-SETUP-06, REQ-SETUP-09, REQ-SETUP-12, REQ-SETUP-17, REQ-SETUP-19)

## 手動検証（実機）
自動テストできない要件の確認項目。

| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| `npm run dev` の LAN アドレスをスマホで開ける | REQ-SETUP-01 | iPhone / Android | 一部確認：`Network:` のアドレスが表示される（クラウド環境）。実機からのアクセスは未確認 | 2026-12-04 |
| sim で `document` を使うと `npm run typecheck` が失敗する | REQ-SETUP-03 | 開発機 | ✅ TS2584 で失敗する | 2026-12-04 |
| `npm run test` が動く | REQ-SETUP-05 | 開発機 | ✅ 38 件成功 | 2026-12-04 |
| 本番 URL を実機で開ける | REQ-SETUP-08 | iPhone / Android | デプロイ済み（オーナー）：https://suraidaaaa.subaccount1.workers.dev/ 。実機での表示は未確認（エージェント環境からは接続できない） | 2026-12-04 |
| スクロール、ピンチ、ダブルタップ、長押しができない | REQ-SETUP-10 | iPhone / Android | | |
| `#ui` がセーフエリアの内側にある | REQ-SETUP-11 | ノッチのある iPhone | | |
| 見た目が住宅街に見える（デモシーン） | REQ-SETUP-17 | iPhone / Android | ヘッドレス Chromium のスクリーンショットでは確認済み。実機は未確認 | |
| 開発ビルドで FPS と lil-gui が出る。本番の dist に lil-gui が含まれない | REQ-SETUP-18 | 開発機 | ✅ 両方確認（ヘッドレス Chromium のスクリーンショット、dist の文字列検索） | 2026-12-04 |
| gzip 後の合計が 1MB 以下 | NFR-SETUP-01 | 開発機 | ✅ 約 160kB（JS 157kB、CSS 1kB、HTML 1kB。GLTFLoader は glb があるときだけ読み込む） | 2026-12-04 |
| 60fps、ドローコール 100 以下 | NFR-SETUP-02 | ミドルレンジのスマホ | | |

## 完了条件
- [x] すべてのタスクが完了している
- [x] 品質ゲート（typecheck / lint / test / build）が通る（E2E も 10 件成功）
- [ ] すべての受け入れ基準を検証済み
- [ ] requirements / design / tasks の status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ
<!--
中断・引き継ぎのときに追記する（新しいものを下に）。書式は AGENTS.md の「引き継ぎ」を参照。
-->

### 2026-12-04 claude@claude/gallant-davinci-larg6o
- 完了: T-SETUP-01〜13、T-SETUP-20、T-SETUP-21（単体テスト 38 件、E2E 10 件が成功）
- 途中: なし
- 次にやること: 実機での手動検証（REQ-SETUP-01、08、10、11、17、NFR-SETUP-02）。デプロイ（REQ-SETUP-08）は人間の指示を待つ。すべて確認できたら status を implemented にする
- 気づいた仕様の問題: なし（実装で決めた細部は design.md「実装時の補足」に記録した）

