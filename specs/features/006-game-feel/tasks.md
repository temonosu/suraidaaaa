---
id: 006-game-feel
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 006 爽快演出 — タスク

## 実装
- [ ] T-FEEL-01 tuning の `feel`・`score` セクションと `scoring.ts`（得点、コンボ、倍率） (REQ-FEEL-03) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-FEEL-02 GameSim にニアミス、スロー、ブースト、ジャンプ、トリック、加速パネルを追加 (REQ-FEEL-01, REQ-FEEL-02, REQ-FEEL-04〜08) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-FEEL-03 `intensity.ts`、SpeedLines、JetFlame、SnowSpray、ソリの見た目（高さ、回転、傾き） (REQ-FEEL-09) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-FEEL-04 `eventFeedback.ts`、Popups、haptics、カメラの揺れの接続 (REQ-FEEL-10) — 🔒 claude@claude/gallant-davinci-larg6o

## テスト
- [ ] T-FEEL-10 scoring と GameSim の演出まわりの単体テスト (REQ-FEEL-01〜08) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-FEEL-11 intensity と eventFeedback の単体テスト (REQ-FEEL-09, REQ-FEEL-10) — 🔒 claude@claude/gallant-davinci-larg6o

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 集中線・炎・雪しぶきでスピード感がある | REQ-FEEL-09 | iPhone / Android | | |
| 文字表示・揺れ・振動が気持ちいい（うるさすぎない） | REQ-FEEL-10 | iPhone / Android | | |
| 演出を入れてもドローコール・FPS が保たれる | NFR-FEEL-01 | ミドルレンジのスマホ | | |

## 完了条件
- [ ] すべてのタスクが完了している
- [ ] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ
