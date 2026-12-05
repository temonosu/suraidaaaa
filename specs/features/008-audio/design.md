---
id: 008-audio
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-05
---

# 008 サウンド — 設計

## 概要
- BGM は `HTMLAudioElement` で流し（ストリーミング再生。全体をメモリに展開しない）、Web Audio API の `MediaElementAudioSourceNode` → `GainNode`（BGM の音量とフェード）→ `GainNode`（オン・オフ）→ 出力 につなぐ。iOS は `audio.volume` を無視するので、音量は Web Audio の Gain で変える。
- 画面ごとの流し方は、DOM に依存しない純粋な関数 `bgmPlan(phase, prev)` で決め、`core/App.ts` が画面に入るときに `Bgm.apply` へ渡す。
- 音の有効化（iOS の制約）は、最初のユーザー操作（pointerdown、pointerup、touchend、keydown）で `AudioContext.resume()` と、音量 0 での `audio.play()` を行う。
- `AudioContext` がない環境では、`audio.volume` と `audio.muted` だけで動かす。再生の失敗（自動再生の制限など）は握りつぶし、エラーにしない。

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-AUDIO-01 | `audio/Bgm.ts` の `unlock`（最初の操作で呼ぶ） |
| REQ-AUDIO-02 | `audio/bgmPlan.ts`（純粋）、`audio/Bgm.ts` の `apply`、`core/App.ts` の `enter` |
| REQ-AUDIO-03 | `bgmPlan`（paused）、`Bgm.setHidden`（`visibilitychange`） |
| REQ-AUDIO-04 | 音声ファイルの加工（下記）、tuning の `audio` |
| REQ-AUDIO-05 | `ui/SoundToggle.ts`、`ui/storage.ts` の `SettingsStore` |
| NFR-AUDIO-01 | `HTMLAudioElement`（`preload = 'auto'`、起動後に src を入れる）、ファイルの加工 |

## モジュール構成
| ファイル | 層 | 責務 |
|---|---|---|
| `src/audio/bgmPlan.ts` | audio | 画面ごとの BGM の流し方（純粋） |
| `src/audio/Bgm.ts` | audio | 再生、音量のフェード、有効化、ページの非表示、オン・オフ |
| `src/ui/SoundToggle.ts` | ui | 音のオン・オフのボタン |
| `src/ui/storage.ts` | ui | `SettingsStore`（音を消したか）を追加 |
| `public/assets/audio/bgm-stage.mp3` | — | ステージの BGM |

## インターフェース
```ts
export interface BgmStep {
  readonly play: boolean;     // 流すか（false ならフェードアウトして止める）
  readonly restart: boolean;  // 頭から流すか
  readonly level: 'full' | 'duck' | 'off';
  readonly fade: number;      // 音量を変える時間（s）
}
export function bgmPlan(phase: Phase, prev: Phase, t: AudioTuning): BgmStep;

export class Bgm {
  constructor(url: string, t: AudioTuning, muted: boolean);
  unlock(): void;                 // 最初のユーザー操作で呼ぶ（何度呼んでもよい）
  apply(step: BgmStep): void;
  setMuted(muted: boolean): void;
  setHidden(hidden: boolean): void;
}
```

## 画面ごとの流し方（`bgmPlan`）
| 画面 | 前の画面 | play | restart | level | fade |
|---|---|---|---|---|---|
| countdown | title、result | true | true | full | `fadeIn` |
| countdown | paused | true | false | full | `fadeIn` |
| playing、goal | （どれでも） | true | false | full | `fadeIn` |
| result | （どれでも） | true | false | duck | `duckTime` |
| paused | （どれでも） | false | false | off | `pauseFade` |
| title | （どれでも） | false | false | off | `fadeOut` |

- 音量：full = `audio.bgmVolume`、duck = `audio.bgmVolume × audio.resultRatio`、off = 0。
- `Bgm.apply`：
  - restart なら、`currentTime = 0` にして、音量 0 から上げる。
  - play なら `audio.play()`（失敗は無視）し、Gain を `fade` 秒で目標の音量へ（`setTargetAtTime`、時定数 `fade / 3`）。
  - play でないなら、Gain を `fade` 秒で 0 にしてから `audio.pause()`（タイマーで、最後の apply のときだけ止める）。
- `setHidden(true)`：`audio.pause()` し、`AudioContext.suspend()`。`setHidden(false)`：`resume()` し、最後の流し方が play なら `audio.play()`。
- `setMuted`：オン・オフの Gain を 0 か 1 に（0.05 秒でなめらかに）。`AudioContext` がないときは `audio.muted`。
- 曲の繰り返しは `audio.loop = true`。

## 音声ファイルの加工（REQ-AUDIO-04、NFR-AUDIO-01）
元の素材（MP3 192kbps、2 分 59 秒、統合ラウドネス −11.3 LUFS、トゥルーピーク +0.8 dBTP。音が割れうる）を、ffmpeg で次のように加工する。
1. 頭の無音（約 0.76 秒）と終わりの無音（約 0.94 秒）を除く（`atrim`。頭から流し始めたときにすぐ鳴り、繰り返しの継ぎ目が短い）。終わりに 0.05 秒のフェードアウトを付け、継ぎ目のプツッという音を防ぐ。
2. ラウドネスを **−16 LUFS、トゥルーピーク −1.5 dBTP** にそろえる（`loudnorm`、2 パス）。
3. MP3 の 96kbps（ジョイントステレオ、44.1kHz）で書き出す（約 2.1MB）。

ゲームの中では、さらに `audio.bgmVolume`（0.6、約 −4.4 dB）を掛けて、聞こえは約 −20 LUFS にする。のちに入れるジェット音と効果音は、これより大きく聞こえるようにする（余地を残す）。

## 音のオン・オフ（REQ-AUDIO-05）
- `SettingsStore`：`localStorage` のキー `jet-sled:muted` に `'1'` / `'0'`。読み書きの失敗は無視し、メモリの値で続ける。
- `SoundToggle`：`#ui` の中の `<button class="sound-toggle">`（`pointer-events: auto`）。右上、上の HUD の行の下（セーフエリアの内側、上から 50px、右から 12px、40 × 40px）。スピーカーの絵（SVG）、消したときは斜線。`aria-pressed` と `aria-label`（「音を消す」／「音を出す」）。
- ボタンの `pointerdown`・`pointerup`・`click` は `stopPropagation` し、`#app` のスワイプの入力に届けない。押してもフォーカスで残らないよう `blur` する。
- 押した操作も音の有効化（`unlock`）になる。

## 調整値（tuning の `audio` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `audio.bgmVolume` | 0.6 | 倍 | BGM の音量（ファイルを −16 LUFS にそろえたうえで掛ける） |
| `audio.resultRatio` | 0.45 | 倍 | リザルト画面での BGM の音量の割合 |
| `audio.fadeIn` | 0.3 | s | 流し始め・再開のフェードイン |
| `audio.fadeOut` | 1.0 | s | タイトルへ戻るときのフェードアウト |
| `audio.duckTime` | 0.8 | s | リザルトで小さくするまでの時間 |
| `audio.pauseFade` | 0.2 | s | 一時停止のフェードアウト |

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-AUDIO-02 | unit | `bgmPlan`：タイトル・リザルトからのカウントダウンは頭から、プレイ中とゴールは full、リザルトは duck、タイトルは止める |
| REQ-AUDIO-03 | unit | `bgmPlan`：一時停止で止め、一時停止からのカウントダウンは続きから |
| REQ-AUDIO-04 | unit | 調整値が 0..1 の範囲で、duck が full より小さい |
| REQ-AUDIO-05 | unit / e2e | `SettingsStore` の保存と読み込み（保存できない環境を含む）。ボタンで切り替わり、再読み込みしても保たれ、押しても画面が変わらない |
| REQ-AUDIO-01 | e2e / manual | 既存の E2E（エラーが出ない）。実機で鳴る |
| NFR-AUDIO-01 | unit | 音声ファイルが 2.5MB 以下 |

## 実装時の補足
- 加工の結果: 頭の無音 0.74 秒を切り、178.12 秒までの 177.4 秒にした（終わりに 0.05 秒のフェードアウトを付け、ループのつなぎ目のノイズを防ぐ）。2回測るラウドネスの正規化で、仕上がりは −16.4 LUFS、ピーク −3.3 dBTP、MP3 96kbps ジョイントステレオで 2,129,397 バイト（約 2.0 MB）
- 読み込み: `Bgm` は 3D モデルの読み込み（`factory.preload`）のあとに作るので、ゲームの開始は待たせない。`preload = 'auto'` で後から読み込み、ストリーミングで流す
- 確認: Chromium で、カウントダウンのあと再生位置が進み、音量の Gain が 0.6（bgmVolume）、音のボタンで消すと 0 になることを確かめた
- 手動検証が必要: 実機（特に iPhone の Safari）で、最初の操作のあとに鳴ること、音量の大きさ、マナーモードのときの扱い、アプリの切り替えから戻ったときの再開
