---
id: 007-game-flow-ui
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-07
---

# 007 ゲームフロー・UI — タスク

## 実装
- [x] T-FLOW-01 `flow.ts`（状態遷移）と tuning の `flow` セクション (REQ-FLOW-01, REQ-FLOW-02, REQ-FLOW-04, REQ-FLOW-07, REQ-FLOW-09)
- [x] T-FLOW-02 `finalScore.ts` と `storage.ts` (REQ-FLOW-05, REQ-FLOW-08)
- [x] T-FLOW-03 HUD、タイトル、カウントダウン、ゴール、リザルト、一時停止の画面 (REQ-FLOW-01, REQ-FLOW-03, REQ-FLOW-06, NFR-FLOW-01)
- [x] T-FLOW-06 ワイプのカメラを坂・起伏・バンクに合わせ、乗り手の頭を追って顔を大きく映す。単体テスト (REQ-FLOW-11)
- [x] T-FLOW-05 ワイプ：`WipeFrame`、`Wipe`（レイヤー、カメラ、描画）、`App` と `GameView` の受け渡し、tuning の `wipe` (REQ-FLOW-11)
- [x] T-FLOW-04 `App` で sim・描画・UI・入力をつなぎ、main.ts をデモシーンからゲームに切り替える。テスト用ステージ (REQ-FLOW-01〜10)
- [x] T-FLOW-07 すぐ反応するボタン（`tapButton`）、flow の `press`、リザルトと一時停止のボタン (REQ-FLOW-06, REQ-FLOW-07, REQ-FLOW-09, REQ-FLOW-10)
- [x] T-FLOW-08 難易度（`applyDifficulty`、tuning の `difficulty`）、難易度ごとの自己ベスト、`GameView.useStage` の作り直しの省略 (REQ-FLOW-08, REQ-FLOW-12)
- [x] T-FLOW-09 タイトルのメニュー（ステージ→難易度）、`AppDeps.stages` (REQ-FLOW-01)
- [x] T-FLOW-13 四つん這いの乗り手 4 人（`CRAWL`、`TitleRiders`、tuning の `title`） (REQ-FLOW-01)
- [x] T-FLOW-17 タイトルに置いたソリに乗り手を座らせ、少し雪に埋もれさせる（`title.sledSink`）と単体テスト (REQ-FLOW-01)
- [x] T-FLOW-18 タイトルのソリから乗り手を外し（ライムは逆さまに戻す）、四つん這いの乗り手も少し雪に埋もれさせる（`title.riderSink`）と単体テスト (REQ-FLOW-01)
- [x] T-FLOW-19 タイトルの 4 人とソリの埋もれた所の雪を押し固める（`imprint.ts`、動的圧雪への描き込み）と単体テスト (REQ-FLOW-01)
- [x] T-FLOW-16 タイトルの 4 人の後ろに乱雑に置いたソリ（`title.sleds`、`TitleRiders`）と単体テスト (REQ-FLOW-01)
- [x] T-FLOW-15 タイトルのカメラワーク（全体、ドアップ、望遠風、上から。`titleCamera.ts`、tuning の `title.shots`）と単体テスト (REQ-FLOW-01)
- [x] T-FLOW-20 ゴール演出（専用カメラワーク `goalCamera.ts`・順位に応じた乗り手モーション `riderPose.ts`・背景演出 `GoalFx.ts`）と単体テスト (REQ-FLOW-04)
- [x] T-FLOW-21 ゴール演出の調整値を tuning の `goal` セクションへ移し、design に設計と調整値表を書く (REQ-FLOW-04)

## テスト
- [x] T-FLOW-10 flow、finalScore、storage の単体テスト (REQ-FLOW-02, REQ-FLOW-04, REQ-FLOW-05, REQ-FLOW-07, REQ-FLOW-08, REQ-FLOW-09)
- [x] T-FLOW-12 ワイプの単体テストと E2E (REQ-FLOW-11)
- [x] T-FLOW-11 E2E：タイトル → カウントダウン → プレイ → ゴール → リザルト → リトライ／タイトル (REQ-FLOW-01〜04, REQ-FLOW-06, REQ-FLOW-07, REQ-FLOW-10)
- [x] T-FLOW-14 単体テスト（flow の press、ボタン、難易度、保存キー）と E2E の更新（ボタンで選んで始め、リザルトはボタンとスワイプ） (REQ-FLOW-01, REQ-FLOW-07, REQ-FLOW-08, REQ-FLOW-10, REQ-FLOW-12)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 文字が読める | NFR-FLOW-01 | iPhone / Android | | |
| 一時停止と再開（アプリ切り替え） | REQ-FLOW-09 | iPhone / Android | | |
| ワイプの大きさ・位置・映り方が邪魔にならず、楽しい。フレームレートが落ちない | REQ-FLOW-11 | iPhone / Android | | |
| タイトル・リザルト・一時停止のボタンが、押してすぐ反応する（押し損じがない） | REQ-FLOW-10 | iPhone / Android | | |
| タイトルの四つん這いの 4 人の見た目と並び、メニューと重ならない | REQ-FLOW-01 | iPhone / Android | | |
| むずかしいの手応え（障害物の多さ、速さ）と、ランクのしきい値 | REQ-FLOW-12 | iPhone / Android | | |

## 完了条件
- [x] すべてのタスクが完了している
- [x] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ

### 2026-12-04 claude@claude/gallant-davinci-larg6o
- 完了: T-FLOW-01〜04、T-FLOW-10、T-FLOW-11（単体テストと E2E。E2E は縦画面と PC で、テスト用ステージのタイトル→リザルト→リトライ→タイトルを通す）
- 次にやること: 実機での手動検証（NFR-FLOW-01、REQ-FLOW-09）

### 2026-12-05 claude@claude/gallant-davinci-larg6o（ワイプ）
- 完了: T-FLOW-05, T-FLOW-12（REQ-FLOW-11）
- 左上に、乗り手とソリを前から映すワイプ。同じ renderer で、画面を描いたあとに枠の内側だけへシザーで描く。three のレイヤー 1 に、ソリ周り・空・山・光源だけを入れる（建物・配置物は描かない）
- 位置は HUD の上段とコンボの行の下（上 86px）。上段のすぐ下では、長いコンボの文字と重なったため
- カメラの値は画面写真で比べて決めた（fov 38、距離 2.8m、高さ 1.25m、見る高さ 0.45m）。開発ビルドの lil-gui に `wipe` フォルダー
- 手動検証が必要: 実機でワイプの大きさ・位置・映り方と、フレームレートが落ちないこと


### 2026-12-05 claude@claude/gallant-davinci-larg6o（ワイプのカメラ）
- 完了: T-FLOW-06（REQ-FLOW-11）
- カメラをソリの「坂の向き」（道の向き・勾配と起伏の傾き・バンク）の空間に置き、上の向きも合わせる。上り坂でカメラが雪にめり込んでいた
- 速いときに乗り手が映らなくなっていた原因：カメラの位置をワールドでなめらかに追っていたため、速さ × 時定数（40 m/s で約 2.4m）だけ遅れ、ソリの横や後ろに回っていた。ソリに対する相対の位置でなめらかにするよう直した
- 顔：乗り手の頭の骨を見る点にし、視野角を狭くしてバストアップに（fov 14、高さ 1.0m、faceLift −0.02m）。画面写真で 5 通りを比べて決めた
- 手動検証が必要: 実機で、大きな起伏・ジャンプ・カーブのバンク中にワイプの顔が枠から外れないこと、狭い視野角での揺れが気にならないこと

### 2026-12-05 claude@claude/gallant-davinci-larg6o（テスト用ステージを短く）
- テスト用ステージ（`?stage=test`）を 400m から 150m に短くした（オーナーの指示「E2Eテスト長いから、1部区間走るだけでいいよ」）。カーブと下り坂は残した（011 design）
- 音の E2E の制限時間を 60 秒にした（読み込みを 2 回するので、ソフトウェア描画の環境では既定の 30 秒ぎりぎり）

### 2026-12-06 claude@claude/gallant-davinci-larg6o（タイトル画面とボタン）
- 完了: T-FLOW-07, T-FLOW-08, T-FLOW-09, T-FLOW-13, T-FLOW-14（REQ-FLOW-01, 06〜10, 12）
- 「ゴールあとのタイトルへとリトライが押しても反応が悪い」の原因：リザルトはスワイプ（画面幅の 8% 以上）にしか反応せず、タップは無視されていた。画面の操作を、pointerup ですぐ反応するボタン（`tapButton`）にした。押した操作は `#app` に届けない（`SwipeInput` が指をキャプチャして click が起きなくなるため）。リザルトと一時停止はスワイプでも操作できる
- タイトル：上にタイトル、右上に音のボタン、中央に四つん這いの乗り手 4 人（左上から右下へ斜め）、下にステージ→難易度のメニュー。タイトルではスワイプで始めない
- 難易度：むずかしいは障害物の確率 ×1.3、1 列の最大数 +1、列の間隔 ×0.85、巡航速度 ×1.08（基準タイムは ÷1.08）。自己ベストは難易度ごと（ふつうはこれまでのキーのまま）
- E2E：ゲームの流れ・ワイプ・音などは通った。`smoke.spec.ts` の「画面サイズが変わると、描画サイズが追従する」（mobile-portrait）は時間切れで失敗するが、今回の変更を外した元のコードでも同じく失敗する（この変更とは別の問題）
- 手動検証が必要: 実機でボタンの反応、タイトルの 4 人の見た目、むずかしいの手応えとランクのしきい値

### 2026-12-06 claude@claude/gallant-davinci-larg6o（タイトルのカメラワーク）
- 完了: T-FLOW-15（REQ-FLOW-01。オーナーの指示「タイトルのカメラワーク複数作る。ドアップ、望遠風。上から」）
- 全体 4.5 秒 → ドアップ 3.5 秒 → 望遠風 4.5 秒 → 上から 4 秒 を繰り返す（切り替えはカット、撮り方の中はゆっくり動く）。タイトルに入るたびに全体から
- 撮り方は `titleCamera.ts`（純粋）と tuning の `title.shots`。開発ビルドでは `__app.view.titleClock` を変えると撮り方を選んで見られる
- 手動検証が必要: 実機で、切り替えの間合い、ドアップの寄り方、望遠風の画角

### 2026-12-06 claude@claude/gallant-davinci-larg6o（タイトルのソリ）
- 完了: T-FLOW-16（REQ-FLOW-01。オーナーの指示「タイトル画面に人物の後ろ側にソリを乱雑に配置して。普通に置いてる物、倒れている物があるように」）
- 4 人の後ろ（前方 8.3〜11.8m）に、プレイヤーの赤（普通に置く）、シアン（横倒し）、ライム（逆さま）、ピンク（普通に置く・斜め）。色はライバルが走るときと同じティント
- 倒れたものも、回したあとの形の一番低い所を地面に着ける（単体テスト）。値は tuning の `title.sleds`
- 手動検証が必要: 実機で、ソリの散らかり具合と、全体・望遠風での見え方


### 2026-12-06 claude@claude/gallant-davinci-larg6o（ソリの乗り手と雪）
- 完了: T-FLOW-17（REQ-FLOW-01。オーナーの指示「ソリに乗り手を乗せて、少し雪に埋もれさせて」）
- 置いた 4 台のソリすべてに、走るときと同じ座席（`RIDER_SEAT`）で座った姿勢（`SIT`）の乗り手を乗せ、ソリと一緒に回す（横倒しのソリでは、乗り手も座ったまま横に倒れている）
- 乗り手を含めた形の一番低い所から `title.sledSink`（0.15m）沈める
- ライムのソリは逆さまをやめ、反対側への横倒し（roll −π/2、yaw −2.0）にした。逆さまだと乗り手の頭が雪に刺さり、ソリがその上に浮いて見えるため

- 手動検証が必要: 実機で、沈み具合と、横倒しの乗り手の見え方

### 2026-12-06 claude@claude/gallant-davinci-larg6o（タイトルの雪への埋もれ）
- 完了: T-FLOW-18（REQ-FLOW-01。オーナーの指示「タイトルでは乗せなくていい。ただし人物やソリが雪に少し埋もれているように」）
- 置いたソリから乗り手を外した（T-FLOW-17 の乗り手は取りやめ）。ライムのソリは逆さま（roll π、yaw 2.2）に戻した
- ソリは `title.sledSink`（0.15m）、四つん這いの乗り手は `title.riderSink`（0.06m。ひざと手が少し埋もれる）だけ沈める
- 手動検証が必要: 実機で、乗り手のひざと手の埋もれ具合

### 2026-12-06 claude@claude/gallant-davinci-larg6o（埋もれた所の圧雪）
- 完了: T-FLOW-19（REQ-FLOW-01。オーナーの指示「埋もれた部分は雪を圧雪させること」）
- 4 人とソリの、雪の面より下に出た形を上から見た跡（2cm 角、深さは 10cm でぼかす）を作り、周りに押し出された雪の盛り上がりを付けて、ソリの跡と同じ動的圧雪（012 REQ-SNOW-03）に描き込む（`render/snow/imprint.ts`、`imprintMesh.ts`、`SnowField.pressImprint`、`NearSnow.setImprints`）
- 描き込むのはタイトルに入ったとき・置き場所が変わったとき・動的圧雪が消されたとき（`SnowField.generation`）だけ。カウントダウンで消える
- あわせて、T-FLOW-18 で直し忘れていた requirements の REQ-FLOW-01 の文（ソリに乗り手を乗せない）を直した
- 気づいたこと: 上からの撮り方では、圧雪の縁に近くの雪の網目（10cm × 15cm）の三角形が少し見える（ソリの跡と同じ描き方による）
- 手動検証が必要: 実機で、圧雪の見え方と、起動時間（跡の計算は PC で約 40ms）

### 2026-12-07 antigravity@antigravity/007-goal-celebration
- オーナーの指示「ゴールした時の演出を追加 専用のカメラワーク 順位に応じたモーション 背景演出」による（REQ-FLOW-04）
- 完了: T-FLOW-20
- 変更内容:
  - 専用カメラワーク（`src/render/camera/goalCamera.ts`）：ゴール直後の後方追従位置からソリ側面を円弧状に回り込み、1位はローアングル＆ズームイン、2〜3位は標準斜め前、最下位は高めの引きアングルで乗り手とソリを映す（リザルト画面の裏側でもゆっくり揺れ続ける）
  - 順位に応じた乗り手モーション（`src/render/game/riderPose.ts`）：1位＝両手バンザイ＋リズミカルな喜び揺れ、2〜3位＝片手ガッツポーズ＋うなずき、最下位＝肩を落として前へうなだれ＋首振り
  - ゴール背景演出（`src/render/fx/GoalFx.ts`）：`Points` 1つのリングバッファによる順位別カラー・量の紙吹雪パーティクル（1位は金・シアン・ピンク・白の豪華180粒＋太陽光の祝福ブースト、2〜3位は爽やか、最下位は控えめなパラパラ）
  - 単体テスト（`tests/unit/render/game/goalCelebration.test.ts`）を追加し、`npm run check`・`npm run trace`・`flow.spec.ts` 通過を確認
- 手動検証が必要: 実機で 1位・2〜3位・最下位それぞれのゴールカメラ・乗り手モーション・紙吹雪の見栄えを確認

### 2026-12-06 claude@claude/gallant-davinci-larg6o（ゴール演出の取り込み）
- PR #12（antigravity/007-goal-celebration）を本番ブランチに取り込んだ（オーナーの指示「新しいprを取り込んで」）
- 完了: T-FLOW-21（REQ-FLOW-04）
- `goalCamera.ts`・`GoalFx.ts`・`GameView` に直接書かれていた値（順位ごとの画角と紙吹雪の量・色、回り込みの時間、紙吹雪の物理、1 位の日の光の倍率）を tuning の `goal` セクションへ移し、design に「ゴール演出」と調整値表を書いた。値は変えていない
- `GoalFx` の `!` をやめ、順位の種類は `riderPose.ts` の `GoalMood` にまとめた
- 作業ログの T-FLOW-20 の記録が T-FLOW-17 の記録の途中に入っていたので、末尾へ移した
- 手動検証が必要: 実機で、1 位・途中の順位・最下位それぞれのゴールの見え方（カメラの回り込み、乗り手の動き、紙吹雪）
