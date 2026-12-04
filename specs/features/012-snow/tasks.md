---
id: 012-snow
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner: claude@claude/gallant-davinci-larg6o
updated: 2026-12-04
---

# 012 雪の表現 — タスク

## 実装
- [ ] T-SNOW-01 tuning の `snow` セクション、`snowCover.ts`、`ModelFactory` の decorate (REQ-SNOW-01) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-SNOW-02 `snowSurface.ts` と `CourseGround` への適用 (REQ-SNOW-02) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-SNOW-03 `TrailPoints`、`SledTrail` (REQ-SNOW-03) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-SNOW-04 `carveRate`、`CarveSpray` と GameView への接続 (REQ-SNOW-04, NFR-SNOW-01) — 🔒 claude@claude/gallant-davinci-larg6o

## テスト
- [ ] T-SNOW-10 snowAmount、hasSnowCover、decorate、TrailPoints、carveRate の単体テスト (REQ-SNOW-01, REQ-SNOW-03, REQ-SNOW-04) — 🔒 claude@claude/gallant-davinci-larg6o

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 屋根や塀の上に雪が積もって見える。ソリや取得物は白くならない | REQ-SNOW-01 | iPhone / Android | | |
| 道路が圧雪に見え、道幅が分かる。きらめきがうるさくない | REQ-SNOW-02 | iPhone / Android | | |
| ソリの跡が滑走部から出て、横の動きで曲がる | REQ-SNOW-03 | iPhone / Android | | |
| 横に動くと外側に雪煙が上がる | REQ-SNOW-04 | iPhone / Android | | |
| 雪の表現を入れても FPS が保たれる | NFR-SNOW-01 | ミドルレンジのスマホ | | |

## 完了条件
- [ ] すべてのタスクが完了している
- [ ] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ
