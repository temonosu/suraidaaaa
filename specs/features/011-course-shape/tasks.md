---
id: 011-course-shape
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 011 コースの起伏とカーブ — タスク

## 実装
- [x] T-COURSE-01 tuning の `course` セクションと `sim/stage/course.ts`（parseCourse、heading・height・gradeAt、cruiseFactor、CoursePath） (REQ-COURSE-01, REQ-COURSE-02, NFR-COURSE-01)
- [x] T-COURSE-02 StageDef に course を加え、GameSim の坂の処理と、generateStage の届く距離を坂の巡航速度で計算する (REQ-COURSE-03, REQ-COURSE-04)
- [x] T-COURSE-03 描画：CourseGround、Scenery・EntityView・SledView・雪しぶき・FollowCamera を CoursePath で置く (REQ-COURSE-05, REQ-COURSE-06, REQ-COURSE-07)
- [x] T-COURSE-04 stage1.json に course を入れ、試走で基準タイムとランクのしきい値を合わせ直す (REQ-COURSE-08)
- [x] T-COURSE-05 坂の頂上で浮く：`curvatureAt`、`GameSim` の `checkHop`・`stepAir`、イベント `hop`、`course.hopMinAccel`・`maxGrade` (REQ-COURSE-09)
- [x] T-COURSE-06 stage1.json を 7100m にし、大きな坂とうねりを入れ、試走で基準タイムとランクのしきい値を合わせ直す (REQ-COURSE-08)
- [x] T-COURSE-07 カーブのバンク：`turnRateAt`・`bankAt`、道路の起伏の横の傾きに足す、ソリ・カメラ・道の端の背景 (REQ-COURSE-10)
- [x] T-COURSE-08 陸橋と立体交差：`lifts`・`liftAt`、地面と背景を周りの高さに、擁壁・欄干・くぐり口・橋・横切る道、区間の横道をなくす、stage1 に3か所 (REQ-COURSE-11)
- [x] T-COURSE-09 道の分岐と合流：`forks`・`forkSpreadAt`、ソリの範囲と道への追従（GameSim）、左右の道の配置（generateStage）、道路の幅・分離帯・背景・近くの路面・カメラ、stage1 に2か所 (REQ-COURSE-12)
- [x] T-COURSE-16 stage1.json の course を 0.7 倍（相似）に縮め、陸橋を平らな所に置き直し、試走で基準タイムとランクのしきい値を合わせ直す。ステージ1の起伏のテストを合わせる (REQ-COURSE-08)
- [x] T-COURSE-17 分岐と合流で、ソリの跡と近くの路面のずらし量を通った所で固定する（合流で道の中央をまたいでも後ろの跡がずれない）。敵 NPC の跡を NPC の所のずらし量で描き込む。単体テスト (REQ-COURSE-12)

## テスト
- [x] T-COURSE-10 course と GameSim の坂の単体テスト (REQ-COURSE-01〜04, REQ-COURSE-08, NFR-COURSE-01)
- [x] T-COURSE-11 描画の配置計算（toWorld、背景の分割、カメラ、ソリの傾き）の単体テスト (REQ-COURSE-05〜07)
- [x] T-COURSE-12 坂の頂上で浮くことと、新しい stage1 の単体テスト (REQ-COURSE-08, REQ-COURSE-09)
- [x] T-COURSE-13 バンクの単体テスト (REQ-COURSE-10)
- [x] T-COURSE-14 陸橋と立体交差の単体テスト (REQ-COURSE-11)
- [x] T-COURSE-15 道の分岐と合流の単体テスト (REQ-COURSE-12)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 道・街並み・カメラがカーブと坂に沿って自然に見える | REQ-COURSE-05, REQ-COURSE-06 | iPhone / Android | | |
| 下り坂の加速が気持ちいい／上り坂で失速しすぎない | REQ-COURSE-03 | iPhone / Android | | |
| 坂でソリの傾きが自然 | REQ-COURSE-07 | iPhone / Android | | |
| 坂の頂上でふわっと浮くのが気持ちいい | REQ-COURSE-09 | iPhone / Android | | |
| カーブで道が傾き、傾いた道を走る感じがする（酔わない） | REQ-COURSE-10 | iPhone / Android | | |
| 陸橋・立体交差が自然に見え、上り下りとくぐる感じが楽しい | REQ-COURSE-11 | iPhone / Android | | |
| 道が分かれる・合流するのが分かりやすく、道を選ぶのが楽しい。分離帯の先端で押し出される感じが不自然でない | REQ-COURSE-12 | iPhone / Android | | |
| 約1分45秒のステージが長すぎず短すぎず、飽きない | REQ-COURSE-08 | iPhone / Android | | |
| FPS とドローコールが保たれる | NFR-COURSE-01 | ミドルレンジのスマホ | | |

## 完了条件
- [ ] すべてのタスクが完了している
- [x] 品質ゲートが通る（E2E も 12 件成功）
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ
<!-- 中断・引き継ぎのときに追記する（新しいものを下に）。書式は AGENTS.md の「引き継ぎ」を参照。 -->

### 2026-12-04 claude@claude/gallant-davinci-larg6o
- 完了: T-COURSE-01〜04、T-COURSE-10、T-COURSE-11
- 次にやること: 実機での手動検証（見た目、下り坂の加速の気持ちよさ、FPS）。`course.slopeAccel`・`slopeCruiseGain` とステージ1の坂の配置の調整
- 気づいた仕様の問題: なし（実装で決めた細部は design.md「実装時の補足」に記録した）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（ステージを長く、起伏を大きく）
- オーナーの指示「ステージの長さも2.5倍程度にする」「道をより立体的に」（選択「起伏を大きく・多く」）による（ADR 0007）
- 完了: T-COURSE-05、T-COURSE-06、T-COURSE-12（REQ-COURSE-08、REQ-COURSE-09）
- テスト: tests/unit/sim/game/hop.test.ts、course.test.ts、stage.test.ts
- 手動検証が必要: 頂上で浮く感じ、2分半のステージの長さと難易度の流れ、基準タイムとランクのしきい値
- 次にやること: T-COURSE-07〜09（バンク、陸橋と立体交差、分岐と合流）。design は 011 design に追記してから実装する

### 2026-12-04 claude@claude/gallant-davinci-larg6o（カーブのバンク）
- オーナーの選択「道の横の傾き（バンク）」による（ADR 0007）
- 完了: T-COURSE-07、T-COURSE-13（REQ-COURSE-10）
- テスト: tests/unit/render/game/bank.test.ts
- 手動検証が必要: カーブでの傾きの大きさ（`course.bankGain`、`maxBank`）とカメラの傾き（`cameraBankRatio`）。酔わないか

### 2026-12-04 claude@claude/gallant-davinci-larg6o（陸橋と立体交差）
- オーナーの選択「陸橋・立体交差」による（ADR 0007）
- 完了: T-COURSE-08、T-COURSE-14（REQ-COURSE-11）
- テスト: tests/unit/render/game/lift.test.ts、course.test.ts（REQ-COURSE-04 の比較に lifts を含めた）
- 仕様の変更: REQ-COURSE-11 の陸橋を盛り土（擁壁と欄干、くぐり口）にし、橋脚は描かないことにした
- 手動検証が必要: 陸橋・立体交差の見た目（擁壁の色、くぐり口、橋）、前後の坂で浮く感じ、FPS

### 2026-12-04 claude@claude/gallant-davinci-larg6o（道の分岐と合流）
- オーナーの指示「道がわかれたり合流したりもする」と選択「走る道が2本に分かれる」による（ADR 0007）
- 完了: T-COURSE-09、T-COURSE-15（REQ-COURSE-12）
- テスト: tests/unit/sim/game/fork.test.ts、tests/unit/render/game/fork.test.ts、stage.test.ts（REQ-STAGE-04 を道ごとに確かめる）
- 仕様の変更: REQ-COURSE-12（分離帯の中身、道と一緒に動くこと）、002 REQ-SLED-07、004 REQ-STAGE-04 に分岐の場合を追加（要レビュー）。調整値 `course.maxForkDrift` を追加
- 手動検証が必要: 分岐の見た目と分かりやすさ、道と一緒に動く感じ、分離帯の先端での押し出し、分岐の中のソリの跡、FPS

### 2026-12-05 claude@claude/gallant-davinci-larg6o（ステージを 0.7 倍に）
- 完了: T-COURSE-16（REQ-COURSE-08）、004 の T-STAGE-08（REQ-STAGE-03）
- オーナーの指示「コースの長さを今の0.7倍にして」による（ADR 0009）。7100m → 4970m。位置・長さ・坂の高さを 0.7 倍にし、勾配とカーブの角度は変えない（相似）
- 陸橋・立体交差は構造をそのままにして、平らな所に置き直した（立体交差の直後のうねり 4 つを 30m 後ろへ）。分岐の分離帯と前後の長さもそのまま
- 試走：自動操作 93.7 秒（縮める前 132.1 秒）、得点 40375（同 56325）。基準タイム 92 秒、ランク S 54000 / A 33000 / B 19000（自動操作との比を据え置き）
- product.md（steering）の「2分半」とステージの流れの表を、オーナーの指示に合わせて約1分45秒に書き換えた
- 手動検証が必要: 実機で、ステージの長さと難易度の流れ、少しきつくなったカーブ、陸橋・立体交差の位置の見た目、基準タイムとランクのしきい値

### 2026-12-06 claude@claude/gallant-davinci-larg6o（合流でソリの跡がずれる）
- 完了: T-COURSE-17（REQ-COURSE-12。オーナーの報告「道の合流部分では圧雪跡がおかしく表示される」）
- 原因: ソリの跡は「ソリのいる側の道の中心（`side × spread`）」からの横位置で持っていた。合流で分離帯がなくなり道の中央をまたぐと `side` が変わり、後ろの跡と近くの路面がまとめて `2 × spread` だけ反対側へずれた。敵 NPC の跡も、プレイヤーの所の `spread` で描き込んでいたので、広がりが変わる所で横にずれた
- 直し方: ずらし量を動的圧雪の行ごとに持つ（`SnowField.rowShift`、テクスチャの B・A に 16bit）。プレイヤーが通った行は通ったときの値に固定し、まだ通っていない行は今の値（`NearSnow.liveShift`。シェーダーの `nearShift` と同じ式）。シェーダーは `laneShift`（`uFieldFixedTo` より後ろは行の値）で近くの路面・跡・遠くの道路の抜き・路肩を置く。SnowField の横位置の引数は道の中心からの位置に揃え、ずらしは中で行ごとに行う
- 単体テスト: 16bit の出し入れ、中央をまたいでも通った所の跡が動かないこと、敵 NPC の跡を NPC の所のずらし量で描くこと（tests/unit/render/snow/snowField.test.ts）
- 確認: ステージ1の合流（1550〜1620m）で右の道から中央をまたいで左へ移る操作を撮り、跡がソリの通った線どおりにつながることを見た。分岐のない所、分岐の途中、タイトルの圧雪も変わらない
- シェーダーの負荷: ずらし量のテクスチャの読み出しは分岐の近くだけ、1 画素 1 回にした。E2E の flow（mobile-portrait）は 2.8 分 → 2.6 分
- E2E: 16 passed / 11 skipped
- 手動検証が必要: 実機で、合流・分岐で中央をまたいだときの跡と、敵 NPC の跡、分岐の近くの FPS

