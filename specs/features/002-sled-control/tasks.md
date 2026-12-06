---
id: 002-sled-control
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-05
---

# 002 ソリ操作 — タスク

## 実装
- [x] T-SLED-01 tuning に `sled`・`input` セクションを追加し、`sim/types.ts`、`sim/sled/sledState.ts` を作る (REQ-SLED-01)
- [x] T-SLED-02 `stepSled` の前進・加速と `applyCrash` (REQ-SLED-01, REQ-SLED-02, REQ-SLED-03, REQ-SLED-18)
- [x] T-SLED-03 ステアリングと横移動の追従・道幅制限 (REQ-SLED-04, REQ-SLED-06, REQ-SLED-07, REQ-SLED-08)
- [x] T-SLED-04 フリック判定（`input/flick.ts`）と横ダッシュ (REQ-SLED-10, REQ-SLED-11, REQ-SLED-12, REQ-SLED-13)
- [x] T-SLED-05 `SwipeInput`（正規化、マルチタッチ、マウス、cancel、有効・無効、スワイプ通知） (REQ-SLED-05, REQ-SLED-09, REQ-SLED-14, REQ-SLED-15, REQ-SLED-16, REQ-SLED-17, NFR-SLED-01)
- [x] T-SLED-06 ソリの傾きの描画（003 のゲーム画面に組み込む） (REQ-SLED-19)
- [x] T-SLED-07 横移動をソリの重み（加速度・減速度・速度の上限）に変え、調整値を更新する (REQ-SLED-06)
- [x] T-SLED-08 急旋回：`SwipeInput` の指の速さ、`InputFrame.sharp`、`applyInput`・`stepLateral` の急旋回、減速、`sharpTurn` イベント (REQ-SLED-11, REQ-SLED-12, REQ-SLED-20, REQ-SLED-21)
- [x] T-SLED-09 急旋回の見た目（振り出しのばね、ヨーとロール、雪しぶき）と音（008 の雪を削る音、しぶきの音） (REQ-SLED-22)
- [x] T-SLED-13 `ModelFactory.createSkinned` と `RiderView`（骨格付きの乗り手、なければ仮アセット）、座席、テクスチャの縮小 (REQ-SLED-23)
- [x] T-SLED-14 `riderPose`（姿勢、重み、反動のばね、骨の回転）と `GameView` からの状態・イベントの受け渡し、`rider` の調整値 (REQ-SLED-24, REQ-SLED-25, REQ-SLED-26, REQ-SLED-27)
- [x] T-SLED-17 乗り手の後頭部の骨の重みを、読み込んだあと `Head` だけに付け直す（`fixFaceWeights`）と単体テスト (REQ-SLED-23)
- [x] T-SLED-16 ニアミスの回避の姿勢（`DODGE_RIGHT`、重み `dodge`、`kickRider` の nearMiss、`rider.dodge*` の調整値）と単体テスト (REQ-SLED-25, REQ-SLED-28)

## テスト
- [x] T-SLED-10 `stepSled` の単体テスト (REQ-SLED-01〜04, REQ-SLED-06〜08, REQ-SLED-11, REQ-SLED-13, REQ-SLED-18)
- [x] T-SLED-11 `detectFlick` と `SwipeInput` の単体テスト (REQ-SLED-05, REQ-SLED-09, REQ-SLED-10, REQ-SLED-12, REQ-SLED-14〜17, NFR-SLED-01)
- [x] T-SLED-12 ソリの重み・急旋回・振り出しの単体テスト (REQ-SLED-06, REQ-SLED-20〜22)
- [x] T-SLED-15 乗り手の単体テスト (REQ-SLED-23〜27)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| ソリの傾きが自然に見える | REQ-SLED-19 | iPhone / Android | | |
| 狙った位置に止められる／意図しないダッシュが起きない／端から端まで1回で動ける | NFR-SLED-02 | iPhone / Android | | |
| ふつうのドラッグの重さがちょうどよい（重すぎてもどかしくない、軽すぎない） | REQ-SLED-06 | iPhone / Android | | |
| 速く振ると急旋回になり、ゆっくりでは出ない。尻の振り出しとゆり戻しが気持ちよい | REQ-SLED-20, REQ-SLED-22 | iPhone / Android | | |
| 急旋回の減速が、気になりすぎない | REQ-SLED-21 | iPhone / Android | | |
| 乗り手が座席に自然に座っている（めり込み、浮き、手の位置） | REQ-SLED-23 | iPhone / Android | | |
| 曲がる・急旋回・ブースト・空中・着地・衝突・ニアミス・ゴールの姿勢と反動が自然で、操作の手ごたえになる | REQ-SLED-24〜27 | iPhone / Android | | |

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

### 2026-12-05 claude@claude/gallant-davinci-larg6o（ソリの重みと急旋回）
- オーナーの指示「操作を1部変更。早くスワイプした時の急旋回モーションを追加。また今は左右移動に速さ制限がほぼない。ソリの重みを手触りとして実現して欲しい」と選択（慣性で重く、指を動かす速さで急旋回、尻を振って横を向く、雪しぶきと音、少し減速する）による
- 完了: T-SLED-07〜09, T-SLED-12（REQ-SLED-06, 11, 12, 20〜22）
- テスト: tests/unit/sim/sled/weight.test.ts、tests/unit/input/sharp.test.ts、tests/unit/render/game/drift.test.ts
- 横移動は時定数の追従から、加速度・減速度・速度の上限の方式に変えた。目標で止まる速さは固定ステップの式（√(h² + 2·b·|e|) − h）にし、急旋回の後の速さが残っても、目標へ向かっているなら急旋回の減速度まで強く止める（初めは行き過ぎた）
- 横の速さの上限を下げたので、ステージ生成（004）の隙間の動き（reach = maxLateralSpeed × reachFactor）も小さくなり、障害物の並びがゆるやかになった（式と reachFactor は変えていない）
- 見た目: スクリーンショットで振り出しとゆり戻しを確認し、driftYaw を 0.55 → 0.75、driftRoll を 0.15 → 0.2 にした
- 開発ビルドの lil-gui に `sled` フォルダー（重み、急旋回、振り出し）を追加した
- 手動検証が必要: 実機で、ふつうのドラッグの重さ（もどかしくないか）、急旋回のしきい値（速く振ったときだけ出るか）、振り出しの大きさ、急旋回の減速、障害物のよけやすさ

### 2026-12-05 claude@claude/gallant-davinci-larg6o（乗り手）
- 完了: T-SLED-13〜15（REQ-SLED-23〜27）
- 届いた `player.rider.glb`（トナカイの着ぐるみの子ども、骨格 19 本）にはアニメーションが含まれていなかった（`blender/tonakai_tento_fixed.blend` と `.usdz` にもアクションはない）。座った姿勢はコードで骨を回して作り、状態で混ぜる（requirements Q6）
- 姿勢：基本（腰掛けに座り、ソリの縁をつかむ）、曲がる、急旋回、ブースト（前かがみ）、空中（両腕を広げる）、ゴール（両腕を上げる）。反動：横の加速度での揺れ、衝突、着地、ジャンプ、ニアミス、速さによる細かい揺れ
- glb のテクスチャを 4096² から 1024² に縮めた（glb 4.6MB → 0.93MB）。元の大きさは .blend に残る
- `ModelFactory.createSkinned` を追加（骨格付きの glTF を SkeletonUtils.clone で複製）。デモシーンの乗り手も RiderView にした
- 手動検証が必要: 実機で、座り位置（めり込み・手の位置）、各姿勢と反動の大きさ（lil-gui の `rider` フォルダーで調整できる）

### 2026-12-06 claude@claude/gallant-davinci-larg6o（T-SLED-16）
- 完了: T-SLED-16（REQ-SLED-25, REQ-SLED-28）。オーナーの指示「Niceで避ける時は専用のモーションを用意して」による
- 回避の姿勢 `DODGE_RIGHT`（左右は鏡写し）、重み `dodge`、`kickRider` の nearMiss で `rider.dodgeHold` 秒保つ。入りは `rider.dodgeIn`、戻りは `rider.dodgeOut`、上体の傾きは `rider.dodgeRoll`
- 開発サーバーで `__app.previewScreenFx('nearMiss', 1)` を呼び、ワイプと後ろからの見た目を確認（障害物の側の腕を掲げ、反対へ倒れる）
- 手動検証が必要: 実機で、回避の姿勢がかっこよく見えるか、保つ時間（0.6 秒）がちょうどよいか

### 2026-12-06 claude@claude/gallant-davinci-larg6o（T-SLED-17）
- 完了: T-SLED-17（REQ-SLED-23）。オーナーの指摘「人物の目玉がズレてない？」による
- 原因：後頭部の頂点が Head と Neck にまたがっていて、頭を大きく上げる（タイトルの四つん這い）と首に残されて前へ押し出され、フードの内側の暗い面が顔の目の辺りから突き抜けていた。立った姿勢では出ない。顔の前面を付け直しても直らず、後頭部を Head だけにすると直った（画面写真で確かめた）
- glb は変えず、読み込んだあとに付け直す。ソリに座る乗り手（ワイプ）にも効く
- 手動検証が必要: 実機で、タイトルのドアップとワイプの顔

