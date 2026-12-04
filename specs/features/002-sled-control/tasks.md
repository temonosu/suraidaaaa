---
id: 002-sled-control
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 002 ソリ操作 — タスク

## 実装
- [ ] T-SLED-01 tuning に `sled`・`input` セクションを追加し、`sim/types.ts`、`sim/sled/sledState.ts` を作る (REQ-SLED-01) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-SLED-02 `stepSled` の前進・加速と `applyCrash` (REQ-SLED-01, REQ-SLED-02, REQ-SLED-03, REQ-SLED-18) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-SLED-03 ステアリングと横移動の追従・道幅制限 (REQ-SLED-04, REQ-SLED-06, REQ-SLED-07, REQ-SLED-08) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-SLED-04 フリック判定（`input/flick.ts`）と横ダッシュ (REQ-SLED-10, REQ-SLED-11, REQ-SLED-12, REQ-SLED-13) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-SLED-05 `SwipeInput`（正規化、マルチタッチ、マウス、cancel、有効・無効、スワイプ通知） (REQ-SLED-05, REQ-SLED-09, REQ-SLED-14, REQ-SLED-15, REQ-SLED-16, REQ-SLED-17, NFR-SLED-01) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-SLED-06 ソリの傾きの描画（003 のゲーム画面に組み込む） (REQ-SLED-19) — 🔒 claude@claude/gallant-davinci-larg6o

## テスト
- [ ] T-SLED-10 `stepSled` の単体テスト (REQ-SLED-01〜04, REQ-SLED-06〜08, REQ-SLED-11, REQ-SLED-13, REQ-SLED-18) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-SLED-11 `detectFlick` と `SwipeInput` の単体テスト (REQ-SLED-05, REQ-SLED-09, REQ-SLED-10, REQ-SLED-12, REQ-SLED-14〜17, NFR-SLED-01) — 🔒 claude@claude/gallant-davinci-larg6o

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| ソリの傾きが自然に見える | REQ-SLED-19 | iPhone / Android | | |
| 狙った位置に止められる／意図しないダッシュが起きない／端から端まで1回で動ける | NFR-SLED-02 | iPhone / Android | | |

## 完了条件
- [ ] すべてのタスクが完了している
- [ ] 品質ゲート（typecheck / lint / test / build）が通る
- [ ] すべての受け入れ基準を検証済み
- [ ] requirements / design / tasks の status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ
<!-- 中断・引き継ぎのときに追記する（新しいものを下に）。書式は AGENTS.md の「引き継ぎ」を参照。 -->
