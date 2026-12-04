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
- [ ] T-STAGE-05 `town.ts`、タイルの種類ごとの配置、`Scenery` の割り当て、土手の切れ目と横道の路面、`env.tree` (REQ-STAGE-09, REQ-STAGE-10, REQ-SNOW-05) — 🔒 claude@claude/gallant-davinci-larg6o

## テスト
- [x] T-STAGE-10 stageDef と generateStage の単体テスト (REQ-STAGE-01〜07, NFR-STAGE-01)
- [x] T-STAGE-11 背景の配置の単体テスト (REQ-STAGE-08)
- [ ] T-STAGE-12 交差点・横道・区画の単体テスト (REQ-STAGE-09, REQ-STAGE-10, REQ-SNOW-05) — 🔒 claude@claude/gallant-davinci-larg6o

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 背景が途切れず、住宅街に見える | REQ-STAGE-08 | iPhone / Android | | |
| 一本道ではなく、横道のある街中を走っている感じがする | REQ-STAGE-09, REQ-STAGE-10 | iPhone / Android | | |
| 序盤はやさしく、終盤は密で盛り上がる | US-2 | iPhone / Android | | |

## 完了条件
- [ ] すべてのタスクが完了している
- [x] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ

### 2026-12-04 claude@claude/gallant-davinci-larg6o
- 完了: T-STAGE-01〜04、T-STAGE-10、T-STAGE-11
- 次にやること: 実機での手動検証。stage1 の密度と難易度の調整
- 気づいた仕様の問題: なし（実装で決めた細部は design.md「実装時の補足」に記録した）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（塀の位置の修正）
- オーナーの指示「塀の位置は調整して」による修正。本番の塀（`env.block-wall.glb`）が長さ方向 X・長さ 4m で作られていて、Z 方向に引き伸ばされ道にはみ出していた
- 長さ可変の glTF を読み込み時に長さ方向 Z・長さ 1 に揃え（001 design）、背景は部品の長さに近い区間に分けて並べるようにした（004 design の補足）。テスト: REQ-SETUP-16、REQ-STAGE-08、REQ-COURSE-05
- 手動検証が必要: 塀が道の外側に収まり、つなぎ目が自然に見えるか（実機）。塀の部品が細かいので、背景の三角形が約 5 万から約 13 万に増えた。実機の FPS を確認する

