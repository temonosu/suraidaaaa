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
- [x] T-AUDIO-04 `AudioOut`（バス、コンプレッサー、オン・オフ、非表示）と `Bgm` のつなぎ替え、`Sound`（App の窓口）と App の接続 (REQ-AUDIO-03, REQ-AUDIO-05, REQ-AUDIO-12)
- [x] T-AUDIO-05 `synth/buffers.ts`（ノイズ、押し固める音の素材） (REQ-AUDIO-06, NFR-AUDIO-02)
- [x] T-AUDIO-06 `sfx/mix.ts` と `sfx/Sfx.ts` の鳴り続ける音（雪の 5 層、ジェット、風）、着地の沈み込み (REQ-AUDIO-06, REQ-AUDIO-07, REQ-AUDIO-08)
- [x] T-AUDIO-07 `sfx/cues.ts` と `sfx/voices.ts`（走り・得点・画面の音、同時発音数） (REQ-AUDIO-07, REQ-AUDIO-09, REQ-AUDIO-10, REQ-AUDIO-11)
- [x] T-AUDIO-08 tuning の `audio` に効果音の調整値を追加し、開発ビルドの調整パネルに出す (REQ-AUDIO-12)

## テスト
- [x] T-AUDIO-10 `bgmPlan`、調整値、`SettingsStore`、音声ファイルの大きさの単体テスト (REQ-AUDIO-02〜05, NFR-AUDIO-01)
- [x] T-AUDIO-11 音のオン・オフの E2E (REQ-AUDIO-05)
- [x] T-AUDIO-12 `snowMix`・`jetMix`・`landStrength`・`cuesForEvent`・`countdownCue`・`rankCue`・`fillCrunch`・調整値の単体テスト (REQ-AUDIO-06〜12, NFR-AUDIO-02)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 最初の操作のあと、カウントダウンで BGM が鳴る | REQ-AUDIO-01, REQ-AUDIO-02 | iPhone / Android | | |
| BGM の音量がちょうどよい（大きすぎない、割れない） | REQ-AUDIO-04 | iPhone / Android | | |
| リザルトで小さくなり、タイトルでフェードアウト、リトライで頭から | REQ-AUDIO-02 | iPhone / Android | | |
| 一時停止とアプリの切り替えで止まり、戻ると続きから | REQ-AUDIO-03 | iPhone / Android | | |
| 音のオン・オフが効き、次に開いても保たれる。ボタンが邪魔にならない | REQ-AUDIO-05 | iPhone / Android | | |
| 雪を押し固めて進む音が、速さ・横の動きで変わり、浮くと消える。繰り返しが耳につかない | REQ-AUDIO-06 | iPhone / Android | | |
| 着地の音の重さ（高く飛んだほど重い） | REQ-AUDIO-07 | iPhone / Android | | |
| ジェット音（アイドリング、速さ、ブースト）と風 | REQ-AUDIO-08 | iPhone / Android | | |
| 走り・得点・画面の音が分かりやすく、BGM とのバランスがよく、重なっても割れない | REQ-AUDIO-09〜12 | iPhone / Android | | |
| 効果音を足しても FPS が落ちない | NFR-AUDIO-02 | iPhone / Android | | |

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

### 2026-12-05 claude@claude/gallant-davinci-larg6o（効果音）
- オーナーの指示「効果音を付けて。特に雪を圧接しながら進んでる感じは丁寧に。」と選択（Web Audio で合成、ジェット音、走りのイベント、得点の音、画面の音、着地）による
- 完了: T-AUDIO-04〜08, T-AUDIO-12（REQ-AUDIO-06〜12、NFR-AUDIO-02）
- テスト: tests/unit/audio/sfx.test.ts。E2E は既存の流れのテスト（音を鳴らしてもエラーが出ない）
- 音量の確認: OfflineAudioContext で筋書き（カウントダウン、加速、横ダッシュ、ジャンプと着地、ブースト、衝突、ゴール、リザルト）を描き出し、0.5 秒ごとの RMS を測った。BGM はゲーム内で約 −26 dBFS。最初の値（snowVolume 0.9、jetVolume 0.45）では雪が約 −16、ジェットが約 −18 と BGM を 10 dB 近く上回ったため、snowVolume 0.35、jetVolume 0.17 にした（雪は巡航で約 −23.5、BGM より約 2.5 dB 大きい）
- 素材の生成は PC で合計約 77 ms かかったので、最初の操作のときにまとめて作るのをやめ、起動後に 1 種類ずつ間を空けて作るようにした（Sfx.prepare）
- 開発ビルドの lil-gui に `audio` フォルダー（音量、速さの範囲、着地）を追加した
- 手動検証が必要: 上の「手動検証（実機）」の表（特に雪の音の質感、着地の重さ、BGM とのバランス、スマホのスピーカーでの聞こえ方、FPS）

### 2026-12-05 claude@claude/gallant-davinci-larg6o（急旋回の音）
- 002 の急旋回に合わせて、REQ-AUDIO-09 に急旋回の音（cue `carve`）を、REQ-AUDIO-06 の雪の音に急旋回中の強め（しぶき 1.6 倍、押し固める音 1.3 倍）を追加した。テストは tests/unit/audio/sfx.test.ts
