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
- [x] T-CAM-03 速度に応じたドリーズーム（カメラが引き、引いた分だけ視野角を狭めてソリの大きさを保つ）。`kickFov` は上乗せの角度にする (REQ-CAM-03)
- [x] T-CAM-04 ドリーズームの引く量を大きくする（`camera.dollyPull`） (REQ-CAM-03)

## テスト
- [x] T-CAM-10 `stepCameraRig` の単体テスト (REQ-CAM-01〜06)
- [x] T-CAM-11 ドリーズームの単体テスト（引く、視野角が狭まる、ソリの大きさと位置が変わらない） (REQ-CAM-03)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 揺れや傾きで酔わない | NFR-CAM-01 | iPhone / Android | | |
| 加速でカメラが引き、背景が迫るドリーズームでスピード感が増す。酔わず、前の障害物が見づらくならない | REQ-CAM-03, NFR-CAM-01 | iPhone / Android | | |

## 完了条件
- [x] すべてのタスクが完了している
- [x] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ

### 2026-12-04 claude@claude/gallant-davinci-larg6o
- 完了: T-CAM-01、T-CAM-02、T-CAM-10
- 次にやること: 実機での手動検証（NFR-CAM-01）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（ドリーズーム）
- オーナーの指示「よりスピード感を感じる為の演出として、速度に応じてカメラが少し引く。その分ドリーズームをするように」と選択「引いて視野角を狭める」による
- 完了: T-CAM-03、T-CAM-11（REQ-CAM-03）
- 仕様の変更: REQ-CAM-03 を速度で視野角を広げる形からドリーズームに変更（要レビュー）。調整値 `camera.fovMin`・`fovMax`・`fovSpeedLow`・`fovSpeedHigh` をなくし、`camera.fov`・`dollyPull`・`dollySpeedLow`・`dollySpeedHigh`・`dollyTau` を追加。`fovTau` は kickFov の戻りだけに使う
- テスト: tests/unit/render/camera/cameraRig.test.ts
- 開発ビルドの lil-gui に `camera` フォルダー（fov、dollyPull、速度の範囲、dollyTau）を追加した
- 手動検証が必要: 引く量（`dollyPull` 0.3）と変化の速さ（`dollyTau`）。速いときに視野が狭くなって前の障害物が見づらくならないか、酔わないか

### 2026-12-05 claude@claude/gallant-davinci-larg6o（引く量）
- オーナーの指示「引く量をもう少し大きくして」による
- 完了: T-CAM-04（REQ-CAM-03）。`camera.dollyPull` 0.3 → 0.5（最高速でソリまでの奥行き 1.5 倍、視野角 62° → 約 44°）
- 手動検証が必要: 引く量、速いときに前の障害物や道の端が見づらくならないか
