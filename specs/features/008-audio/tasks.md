---
id: 008-audio
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
updated: 2026-12-05
---

# 008 サウンド — タスク

## 実装
- [ ] T-AUDIO-01 BGM の音声ファイルの加工（無音のカット、ラウドネス −16 LUFS・トゥルーピーク −1.5 dBTP、MP3 96kbps）と `public/assets/audio/bgm-stage.mp3` (REQ-AUDIO-04, NFR-AUDIO-01) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-AUDIO-02 tuning の `audio` セクション、`audio/bgmPlan.ts`、`audio/Bgm.ts`、`core/App.ts` への接続（画面、ページの非表示、最初の操作での有効化） (REQ-AUDIO-01, REQ-AUDIO-02, REQ-AUDIO-03) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-AUDIO-03 `ui/SoundToggle.ts`、`SettingsStore`、スタイル (REQ-AUDIO-05) — 🔒 claude@claude/gallant-davinci-larg6o

## テスト
- [ ] T-AUDIO-10 `bgmPlan`、調整値、`SettingsStore`、音声ファイルの大きさの単体テスト (REQ-AUDIO-02〜05, NFR-AUDIO-01) — 🔒 claude@claude/gallant-davinci-larg6o
- [ ] T-AUDIO-11 音のオン・オフの E2E (REQ-AUDIO-05) — 🔒 claude@claude/gallant-davinci-larg6o

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 最初の操作のあと、カウントダウンで BGM が鳴る | REQ-AUDIO-01, REQ-AUDIO-02 | iPhone / Android | | |
| BGM の音量がちょうどよい（大きすぎない、割れない） | REQ-AUDIO-04 | iPhone / Android | | |
| リザルトで小さくなり、タイトルでフェードアウト、リトライで頭から | REQ-AUDIO-02 | iPhone / Android | | |
| 一時停止とアプリの切り替えで止まり、戻ると続きから | REQ-AUDIO-03 | iPhone / Android | | |
| 音のオン・オフが効き、次に開いても保たれる。ボタンが邪魔にならない | REQ-AUDIO-05 | iPhone / Android | | |

## 完了条件
- [ ] すべてのタスクが完了している
- [ ] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ
<!-- 中断・引き継ぎのときに追記する（新しいものを下に）。書式は AGENTS.md の「引き継ぎ」を参照。 -->
