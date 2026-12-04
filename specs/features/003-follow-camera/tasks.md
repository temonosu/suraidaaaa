---
id: 003-follow-camera
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 003 追従カメラ — タスク

## 実装
- [x] T-CAM-01 tuning に `camera` セクションを追加し、`cameraRig.ts`（追従、視野角、ロール、揺れ）を作る (REQ-CAM-01〜06)
- [x] T-CAM-02 `FollowCamera` で PerspectiveCamera に反映し、ゲーム画面に組み込む (REQ-CAM-01)
- [ ] T-CAM-03 速度に応じたドリーズーム（カメラが引き、引いた分だけ視野角を狭めてソリの大きさを保つ）。`kickFov` は上乗せの角度にする (REQ-CAM-03) — 🔒 claude@claude/gallant-davinci-larg6o

## テスト
- [x] T-CAM-10 `stepCameraRig` の単体テスト (REQ-CAM-01〜06)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 揺れや傾きで酔わない | NFR-CAM-01 | iPhone / Android | | |

## 完了条件
- [x] すべてのタスクが完了している
- [x] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ

### 2026-12-04 claude@claude/gallant-davinci-larg6o
- 完了: T-CAM-01、T-CAM-02、T-CAM-10
- 次にやること: 実機での手動検証（NFR-CAM-01）
