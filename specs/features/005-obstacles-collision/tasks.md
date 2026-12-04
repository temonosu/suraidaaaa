---
id: 005-obstacles-collision
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 005 障害物・衝突 — タスク

## 実装
- [x] T-OBS-01 `collide.ts` と tuning の `collision` セクション (REQ-OBS-01, REQ-OBS-02, REQ-OBS-05)
- [x] T-OBS-02 `GameSim`（ソリ、当たり判定、取得、イベント、走査範囲） (REQ-OBS-03, REQ-OBS-05, REQ-OBS-06)
- [x] T-OBS-03 `EntityView`（インスタンス描画、コインの回転、跳ね飛ばし、非表示） (REQ-OBS-04, REQ-OBS-07)

## テスト
- [x] T-OBS-10 当たり判定と GameSim の単体テスト (REQ-OBS-01〜03, REQ-OBS-05, REQ-OBS-06, NFR-OBS-01)
- [x] T-OBS-11 EntityView の単体テスト (REQ-OBS-07)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 当たった障害物が跳ね飛ぶ | REQ-OBS-04 | iPhone / Android | | |
| 見た目どおりに当たる・すり抜けられる | US-1 | iPhone / Android | | |

## 完了条件
- [x] すべてのタスクが完了している
- [x] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ

### 2026-12-04 claude@claude/gallant-davinci-larg6o
- 完了: T-OBS-01〜03、T-OBS-10、T-OBS-11
- 次にやること: 実機での手動検証（REQ-OBS-04、US-1）
