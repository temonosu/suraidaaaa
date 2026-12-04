---
id: NNN-feature-name
status: draft
owner:               # 執筆中の担当（例：claude@claude/002-design）。空なら誰も作業していない
updated: YYYY-MM-DD
---

# NNN 機能名 — タスク

<!--
- 上から順に実装すれば完成する順番で並べる
- 1タスクは1コミット程度の大きさにする
- 各タスクに対応する REQ / NFR を () で書く
- 完了したら [x] にする
- 着手するときは行末に「— 🔒 <エージェント名>@<ブランチ名>」を書いて push する。終わったら消す（AGENTS.md）
-->

## 実装
- [ ] T-AREA-01 … (REQ-AREA-01)
- [ ] T-AREA-02 … (REQ-AREA-02)
<!-- 例：- [ ] T-AREA-03 … (REQ-AREA-03) — 🔒 antigravity@antigravity/NNN-topic -->

## テスト
- [ ] T-AREA-10 … のテストを書く (REQ-AREA-01)

## 手動検証（実機）
自動テストできない要件の確認項目。

| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| … | NFR-AREA-01 | iPhone / Android | | |

## 完了条件
- [ ] すべてのタスクが完了している
- [ ] 品質ゲート（typecheck / lint / test / build）が通る
- [ ] すべての受け入れ基準を検証済み
- [ ] requirements / design / tasks の status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ
<!--
中断・引き継ぎのときに追記する（新しいものを下に）。書式は AGENTS.md の「引き継ぎ」を参照。
### YYYY-MM-DD <エージェント名>@<ブランチ名>
- 完了:
- 途中:
- 次にやること:
- 気づいた仕様の問題:
-->
