---
id: 011-course-shape
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 011 コースの起伏とカーブ — タスク

## 実装
- [ ] T-COURSE-01 tuning の `course` セクションと `sim/stage/course.ts`（parseCourse、heading・height・gradeAt、cruiseFactor、CoursePath） (REQ-COURSE-01, REQ-COURSE-02, NFR-COURSE-01) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-COURSE-02 StageDef に course を加え、GameSim の坂の処理と、generateStage の届く距離を坂の巡航速度で計算する (REQ-COURSE-03, REQ-COURSE-04) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-COURSE-03 描画：CourseGround、Scenery・EntityView・SledView・雪しぶき・FollowCamera を CoursePath で置く (REQ-COURSE-05, REQ-COURSE-06, REQ-COURSE-07) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-COURSE-04 stage1.json に course を入れ、試走で基準タイムとランクのしきい値を合わせ直す (REQ-COURSE-08) — 🔒 claude@claude/gallant-davinci-larg6o

## テスト
- [ ] T-COURSE-10 course と GameSim の坂の単体テスト (REQ-COURSE-01〜04, REQ-COURSE-08, NFR-COURSE-01) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-COURSE-11 描画の配置計算（toWorld、背景の分割、カメラ、ソリの傾き）の単体テスト (REQ-COURSE-05〜07) — 🔒 claude@claude/gallant-davinci-larg6o

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 道・街並み・カメラがカーブと坂に沿って自然に見える | REQ-COURSE-05, REQ-COURSE-06 | iPhone / Android | | |
| 下り坂の加速が気持ちいい／上り坂で失速しすぎない | REQ-COURSE-03 | iPhone / Android | | |
| 坂でソリの傾きが自然 | REQ-COURSE-07 | iPhone / Android | | |
| FPS とドローコールが保たれる | NFR-COURSE-01 | ミドルレンジのスマホ | | |

## 完了条件
- [ ] すべてのタスクが完了している
- [ ] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ
<!-- 中断・引き継ぎのときに追記する（新しいものを下に）。書式は AGENTS.md の「引き継ぎ」を参照。 -->
