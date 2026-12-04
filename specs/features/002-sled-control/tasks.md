---
id: 002-sled-control
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 002 ソリ操作 — タスク

## 実装
- [x] T-SLED-01 tuning に `sled`・`input` セクションを追加し、`sim/types.ts`、`sim/sled/sledState.ts` を作る (REQ-SLED-01)
- [x] T-SLED-02 `stepSled` の前進・加速と `applyCrash` (REQ-SLED-01, REQ-SLED-02, REQ-SLED-03, REQ-SLED-18)
- [x] T-SLED-03 ステアリングと横移動の追従・道幅制限 (REQ-SLED-04, REQ-SLED-06, REQ-SLED-07, REQ-SLED-08)
- [x] T-SLED-04 フリック判定（`input/flick.ts`）と横ダッシュ (REQ-SLED-10, REQ-SLED-11, REQ-SLED-12, REQ-SLED-13)
- [x] T-SLED-05 `SwipeInput`（正規化、マルチタッチ、マウス、cancel、有効・無効、スワイプ通知） (REQ-SLED-05, REQ-SLED-09, REQ-SLED-14, REQ-SLED-15, REQ-SLED-16, REQ-SLED-17, NFR-SLED-01)
- [x] T-SLED-06 ソリの傾きの描画（003 のゲーム画面に組み込む） (REQ-SLED-19)

## テスト
- [x] T-SLED-10 `stepSled` の単体テスト (REQ-SLED-01〜04, REQ-SLED-06〜08, REQ-SLED-11, REQ-SLED-13, REQ-SLED-18)
- [x] T-SLED-11 `detectFlick` と `SwipeInput` の単体テスト (REQ-SLED-05, REQ-SLED-09, REQ-SLED-10, REQ-SLED-12, REQ-SLED-14〜17, NFR-SLED-01)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| ソリの傾きが自然に見える | REQ-SLED-19 | iPhone / Android | | |
| 狙った位置に止められる／意図しないダッシュが起きない／端から端まで1回で動ける | NFR-SLED-02 | iPhone / Android | | |

## 完了条件
- [x] すべてのタスクが完了している
- [x] 品質ゲート（typecheck / lint / test / build）が通る
- [ ] すべての受け入れ基準を検証済み
- [ ] requirements / design / tasks の status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ
<!-- 中断・引き継ぎのときに追記する（新しいものを下に）。書式は AGENTS.md の「引き継ぎ」を参照。 -->

### 2026-12-04 claude@claude/gallant-davinci-larg6o
- 完了: T-SLED-06（ソリの傾きは `render/game/sledPose.ts` と `SledView` で描画。単体テストも追加）
- 次にやること: 実機での手動検証（REQ-SLED-19、NFR-SLED-02）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（道の分岐）
- REQ-SLED-07 に、道が分かれている区間の制限を追加（011 REQ-COURSE-12）。実装とテストは 011 の T-COURSE-09、T-COURSE-15（`sledPhysics` の `LateralBounds`・`forkBounds`、tests/unit/sim/game/fork.test.ts）
- 手動検証が必要: 分離帯の手前で止まる感じ（道の端と同じか）
