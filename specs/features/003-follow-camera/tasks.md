---
id: 003-follow-camera
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 003 追従カメラ — タスク

## 実装
- [ ] T-CAM-01 tuning に `camera` セクションを追加し、`cameraRig.ts`（追従、視野角、ロール、揺れ）を作る (REQ-CAM-01〜06) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-CAM-02 `FollowCamera` で PerspectiveCamera に反映し、ゲーム画面に組み込む (REQ-CAM-01) — 🔒 claude@claude/gallant-davinci-larg6o

## テスト
- [ ] T-CAM-10 `stepCameraRig` の単体テスト (REQ-CAM-01〜06) — 🔒 claude@claude/gallant-davinci-larg6o

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 揺れや傾きで酔わない | NFR-CAM-01 | iPhone / Android | | |

## 完了条件
- [ ] すべてのタスクが完了している
- [ ] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ
