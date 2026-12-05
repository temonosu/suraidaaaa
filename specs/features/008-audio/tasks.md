---
id: 008-audio
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
updated: 2026-12-05
---

# 008 サウンド — タスク

## 実装
- [x] T-AUDIO-01 BGM の音声ファイルの加工（無音のカット、ラウドネス −16 LUFS・トゥルーピーク −1.5 dBTP、MP3 96kbps）と `public/assets/audio/bgm-stage.mp3` (REQ-AUDIO-04, NFR-AUDIO-01)
- [x] T-AUDIO-02 tuning の `audio` セクション、`audio/bgmPlan.ts`、`audio/Bgm.ts`、`core/App.ts` への接続（画面、ページの非表示、最初の操作での有効化） (REQ-AUDIO-01, REQ-AUDIO-02, REQ-AUDIO-03)
- [x] T-AUDIO-03 `ui/SoundToggle.ts`、`SettingsStore`、スタイル (REQ-AUDIO-05)

## テスト
- [x] T-AUDIO-10 `bgmPlan`、調整値、`SettingsStore`、音声ファイルの大きさの単体テスト (REQ-AUDIO-02〜05, NFR-AUDIO-01)
- [x] T-AUDIO-11 音のオン・オフの E2E (REQ-AUDIO-05)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 最初の操作のあと、カウントダウンで BGM が鳴る | REQ-AUDIO-01, REQ-AUDIO-02 | iPhone / Android | | |
| BGM の音量がちょうどよい（大きすぎない、割れない） | REQ-AUDIO-04 | iPhone / Android | | |
| リザルトで小さくなり、タイトルでフェードアウト、リトライで頭から | REQ-AUDIO-02 | iPhone / Android | | |
| 一時停止とアプリの切り替えで止まり、戻ると続きから | REQ-AUDIO-03 | iPhone / Android | | |
| 音のオン・オフが効き、次に開いても保たれる。ボタンが邪魔にならない | REQ-AUDIO-05 | iPhone / Android | | |

## 完了条件
- [x] すべてのタスクが完了している
- [x] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ
<!-- 中断・引き継ぎのときに追記する（新しいものを下に）。書式は AGENTS.md の「引き継ぎ」を参照。 -->

### 2026-12-05 claude@claude/gallant-davinci-larg6o（ステージの BGM）
- オーナーの指示「これはステージ用bgmです。音量バランスを調整して実装して」と選択（008 の承認を任せる、カウントダウンからリザルトまで、音のボタンを付ける）による
- 完了: T-AUDIO-01〜03, T-AUDIO-10, T-AUDIO-11（REQ-AUDIO-01〜05、NFR-AUDIO-01）
- テスト: tests/unit/audio/bgm.test.ts、tests/e2e/audio.spec.ts
- 加工の結果は design.md の「実装時の補足」（−16.4 LUFS、ピーク −3.3 dBTP、約 2.0 MB）
- 手動検証が必要: 上の「手動検証（実機）」の表のすべて（特に iPhone で鳴るか、音量のバランス）
- 気づいた仕様の問題: tech.md の「最初のダウンロード 3MB」に対し、BGM はゲーム開始後に読み込むので含めない扱いにした（requirements の Q1）。なお 3D モデルだけで既にこの予算を超えている
