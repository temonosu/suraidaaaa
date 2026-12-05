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
- [x] T-STAGE-05 `town.ts`、タイルの種類ごとの配置、`Scenery` の割り当て、土手の切れ目と横道の路面、`env.tree` (REQ-STAGE-09, REQ-STAGE-10, REQ-SNOW-05)
- [x] T-STAGE-06 stage1.json の区間を 7100m に合わせる（ひと息の区間を追加。ADR 0007） (REQ-STAGE-03)
- [x] T-STAGE-07 商店の区画と家の種類：アセットの登録、`town.ts`・`sceneryLayout.ts`、`Scenery` のインスタンスを詰めて並べる (REQ-STAGE-11)
- [x] T-STAGE-08 stage1.json の区間を 4970m（0.7 倍）に合わせる (REQ-STAGE-03)

## テスト
- [x] T-STAGE-10 stageDef と generateStage の単体テスト (REQ-STAGE-01〜07, NFR-STAGE-01)
- [x] T-STAGE-11 背景の配置の単体テスト (REQ-STAGE-08)
- [x] T-STAGE-12 交差点・横道・区画の単体テスト (REQ-STAGE-09, REQ-STAGE-10, REQ-SNOW-05)
- [x] T-STAGE-13 商店の区画と家の種類の単体テスト (REQ-STAGE-11)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 背景が途切れず、住宅街に見える | REQ-STAGE-08 | iPhone / Android | | |
| 一本道ではなく、横道のある街中を走っている感じがする | REQ-STAGE-09, REQ-STAGE-10 | iPhone / Android | | |
| コンビニや商店があり、家の種類が変わって、街並みが単調でない | REQ-STAGE-11 | iPhone / Android | | |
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

### 2026-12-04 claude@claude/gallant-davinci-larg6o（塀の位置の修正）
- オーナーの指示「塀の位置は調整して」による修正。本番の塀（`env.block-wall.glb`）が長さ方向 X・長さ 4m で作られていて、Z 方向に引き伸ばされ道にはみ出していた
- 長さ可変の glTF を読み込み時に長さ方向 Z・長さ 1 に揃え（001 design）、背景は部品の長さに近い区間に分けて並べるようにした（004 design の補足）。テスト: REQ-SETUP-16、REQ-STAGE-08、REQ-COURSE-05
- 手動検証が必要: 塀が道の外側に収まり、つなぎ目が自然に見えるか（実機）。塀の部品が細かいので、背景の三角形が約 5 万から約 13 万に増えた。実機の FPS を確認する

### 2026-12-04 claude@claude/gallant-davinci-larg6o（交差点と横道、区画の変化）
- オーナーの指示「一本道ではなくあくまで街中を走ってる感を出したい（ある程度道はあるように）」と、方式の選択「見た目で街にする」による。走る道（sim のコース、障害物、当たり判定）は変えていない
- 完了: T-STAGE-05、T-STAGE-12（REQ-STAGE-09、REQ-STAGE-10、012 REQ-SNOW-05）
  - `town.ts`：タイル番号から十字路・T字路・横道なしと、区画（家並み、月極駐車場、公園）、アパートと自販機の位置を決める
  - 横道：両側の塀と家並み、電柱と電線、角のカーブミラー、「止まれ」。土手と道の外の雪を横道の所で下げ、横道の路面を足した
  - 家並みの奥にも一軒家を1列置き、街区が空いて見えないようにした。前のタイルの横道の家並みと重ならないよう、奥の列と公園の木はタイルの手前の端から 10〜13m より奥に置く
  - 仮アセット `env.tree` を追加（assets.md）
- テスト: tests/unit/render/game/town.test.ts（REQ-STAGE-09、REQ-STAGE-10、REQ-SNOW-05）。course.test.ts、game.test.ts は回した部品の横幅（`placementHalfX`）を使うように直した
- 手動検証が必要: 横道のある街中を走っている感じがするか。背景の三角形が約 23 万から約 42 万に増えたので、実機の FPS を確認する
- 気づいた仕様の問題: なし

### 2026-12-04 claude@claude/gallant-davinci-larg6o（店と家のバリエーション、ステージを長く）
- オーナーの指示「コンビニや商店のモデルも街並みに使って」「ステージの長さも2.5倍程度にする」による
- 完了: T-STAGE-06（stage1 の区間を 7100m に。011 と同じコミット）、T-STAGE-07、T-STAGE-13（REQ-STAGE-11）
  - アセット `env.house-warm`・`house-modern`・`house-japanese`・`house-compact`・`convenience-store`・`shop-retro` を登録（glTF はあった。assets.md に追加）
  - 家・店・アパート・自販機の正面を道へ向けた（自販機は右側で外を向いていたのを直した）
  - Scenery は使う数のインスタンスだけを描くようにした（大きさ 0 で隠すのをやめた）
- テスト: tests/unit/render/game/town.test.ts（REQ-STAGE-11 ほか）
- 手動検証が必要: 店と家の見た目、実機の FPS（背景の三角形 約 44 万）
- 気づいた仕様の問題: なし

### 2026-12-04 claude@claude/gallant-davinci-larg6o（道の分岐、陸橋・立体交差）
- REQ-STAGE-04 に、道が分かれている区間の列の置き方を追加（011 REQ-COURSE-12）。実装とテストは 011 の T-COURSE-09、T-COURSE-15（`generateStage` の道ごとの列、stage.test.ts と fork.test.ts）
- 陸橋・立体交差と分岐の区間のタイルには横道を作らない（011 REQ-COURSE-11、12）
- 手動検証が必要: 左右の道の並びの違いが、道を選ぶ意味になっているか

### 2026-12-05 claude@claude/gallant-davinci-larg6o（ステージを 0.7 倍に）
- 完了: T-STAGE-08（REQ-STAGE-03）。stage1.json の区間を 0.7 倍（4970m）にした。巡航速度・列の間隔・確率は変えていない（ADR 0009。詳細は 011 の作業ログ）
- 区間の境目を決め打ちしていた単体テスト（segmentAt、区間ごとの密度）を新しい境目に合わせた
