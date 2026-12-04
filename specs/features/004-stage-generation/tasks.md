---
id: 004-stage-generation
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 004 ステージ生成 — タスク

## 実装
- [x] T-STAGE-01 `sim/random.ts`、`stageDef.ts`（型、parseStageDef、segmentAt）、`entity.ts`、`footprint.ts` (REQ-STAGE-01, REQ-STAGE-02, REQ-STAGE-03)
- [x] T-STAGE-02 `generateStage`（列、隙間、取得物とギミック、ゴール） (REQ-STAGE-02〜07)
- [x] T-STAGE-03 `stage1.json` と tuning の `stage` セクション (REQ-STAGE-01, REQ-STAGE-03)
- [x] T-STAGE-04 背景：`sceneryLayout.ts` へ移動し、`Scenery` を作る (REQ-STAGE-08)

## テスト
- [x] T-STAGE-10 stageDef と generateStage の単体テスト (REQ-STAGE-01〜07, NFR-STAGE-01)
- [x] T-STAGE-11 背景の配置の単体テスト (REQ-STAGE-08)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 背景が途切れず、住宅街に見える | REQ-STAGE-08 | iPhone / Android | | |
| 序盤はやさしく、終盤は密で盛り上がる | US-2 | iPhone / Android | | |

## 完了条件
- [x] すべてのタスクが完了している
- [x] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ

### 2026-12-04 claude@claude/gallant-davinci-larg6o
- 完了: T-STAGE-01〜04、T-STAGE-10、T-STAGE-11
- 次にやること: 実機での手動検証。stage1 の密度と難易度の調整
- 気づいた仕様の問題: なし（実装で決めた細部は design.md「実装時の補足」に記録した）
