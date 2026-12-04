---
id: 007-game-flow-ui
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 007 ゲームフロー・UI — タスク

## 実装
- [ ] T-FLOW-01 `flow.ts`（状態遷移）と tuning の `flow` セクション (REQ-FLOW-01, REQ-FLOW-02, REQ-FLOW-04, REQ-FLOW-07, REQ-FLOW-09) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-FLOW-02 `finalScore.ts` と `storage.ts` (REQ-FLOW-05, REQ-FLOW-08) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-FLOW-03 HUD、タイトル、カウントダウン、ゴール、リザルト、一時停止の画面 (REQ-FLOW-01, REQ-FLOW-03, REQ-FLOW-06, NFR-FLOW-01) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-FLOW-04 `App` で sim・描画・UI・入力をつなぎ、main.ts をデモシーンからゲームに切り替える。テスト用ステージ (REQ-FLOW-01〜10) — 🔒 claude@claude/gallant-davinci-larg6o

## テスト
- [ ] T-FLOW-10 flow、finalScore、storage の単体テスト (REQ-FLOW-02, REQ-FLOW-04, REQ-FLOW-05, REQ-FLOW-07, REQ-FLOW-08, REQ-FLOW-09) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-FLOW-11 E2E：タイトル → カウントダウン → プレイ → ゴール → リザルト → リトライ／タイトル (REQ-FLOW-01〜04, REQ-FLOW-06, REQ-FLOW-07, REQ-FLOW-10) — 🔒 claude@claude/gallant-davinci-larg6o

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 文字が読める | NFR-FLOW-01 | iPhone / Android | | |
| 一時停止と再開（アプリ切り替え） | REQ-FLOW-09 | iPhone / Android | | |

## 完了条件
- [ ] すべてのタスクが完了している
- [ ] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ
