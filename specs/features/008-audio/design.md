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

## 効果音（REQ-AUDIO-06〜12、NFR-AUDIO-02）

### 構成
音声ファイルは使わず、Web Audio で合成する。合成の素材（ノイズのデータ、48 kHz）は、起動後に 1 種類ずつ間を空けて作り（`Sfx.prepare`。1 種類あたり PC で 6〜21 ms）、音の有効化（`unlock`）のあとに `AudioBuffer` にしてノードを一度だけ作る（`Sfx.ensure`）。素材の周波数は AudioContext と違ってもよい（再生時に変換される）。

| ファイル | 層 | 責務 |
|---|---|---|
| `src/audio/AudioOut.ts` | audio | `AudioContext`、BGM と効果音の行き先（バス）、コンプレッサー、オン・オフ、ページの非表示 |
| `src/audio/Sound.ts` | audio | App から使う窓口。BGM と効果音をまとめ、画面・フレーム・イベントを受ける |
| `src/audio/synth/buffers.ts` | audio | ノイズと「押し固める音」の素材を Float32Array に書く（純粋。乱数の種で決まる） |
| `src/audio/sfx/mix.ts` | audio | 鳴り続ける音（雪、ジェット、風）の音量・高さ・明るさを状態から決める（純粋） |
| `src/audio/sfx/cues.ts` | audio | イベント・カウントダウン・ランクから、鳴らす音（キュー）を決める（純粋） |
| `src/audio/sfx/voices.ts` | audio | キューごとの、一度だけ鳴る音のノードの組み立て |
| `src/audio/sfx/Sfx.ts` | audio | 鳴り続ける音のノード（一度だけ作る）、毎フレームの値の更新、キューの再生と同時発音数 |

`Bgm` は `AudioOut` の BGM のバスにつなぐように変える（オン・オフは `AudioOut` がまとめて行う。`AudioContext` がない環境では、BGM だけを `audio.muted` で消し、効果音は鳴らさない）。

```
BGM:   MediaElementSource → level(Gain) ───────────────────────────┐
効果音: 雪・ジェット・風・キュー → sfx(Gain) → Compressor → sfxVolume(Gain) ─┤→ mute(Gain) → destination
```
- コンプレッサー：threshold −14 dB、knee 6 dB、ratio 4、attack 3 ms、release 0.15 s（重なっても割れない。REQ-AUDIO-12）。
- ページの非表示：`AudioContext.suspend()`（BGM・効果音のすべて）。

### App とのつなぎ
```ts
export class Sound {
  constructor(opts: { bgmUrl: string; tuning: AudioTuning; muted: boolean });
  unlock(): void;
  setMuted(muted: boolean): void;
  setHidden(hidden: boolean): void;
  enter(phase: Phase, prev: Phase, rank: Rank | null): void; // BGM の流し方、ゴール・ランクの音、鳴り続ける音の画面ごとの扱い
  countdown(label: string): void;                            // ラベルが変わったときだけ鳴らす
  frame(sim: GameSim, phase: Phase, dt: number): void;       // 描画フレームごと。sim を読むだけ
  events(events: readonly GameEvent[], sim: GameSim): void;  // flushEvents から
}
```

### 鳴り続ける音（`mix.ts`。純粋）
入力：前進速度 `speed`、ゲーム内の時間の速さ `timeScale`（ニアミスのスロー、ゴール後の `flow.goalTimeScale`）、横の速さ `vx`、浮いているか、ブースト中か、進んだ距離、画面、着地からの時間と強さ。
- 実際の速さ `ve = speed × timeScale`。速さの割合 `v = clamp((ve − sfxSpeedLow) / (sfxSpeedHigh − sfxSpeedLow), 0, 1)`。動き出し `p = clamp(ve / 8, 0, 1)`。
- 雪の音は、プレイ中とゴールの後だけ鳴らす。浮いている間は 0（`airFade` で素早く消す）。

#### 雪を押し固めて進む音（REQ-AUDIO-06）
| 層 | 素材 → 処理 | 音量（× `snowVolume`） | 高さ・明るさ |
|---|---|---|---|
| 擦れる音 | ピンクノイズ（2.7 s のループ）→ ローパス | `0.5 · p · (0.35 + 0.65 v^0.8)` | ローパス `700 + 3800 v^1.2` Hz |
| 押し固める音（粗い） | 押し固める音・粗（3.1 s）→ バンドパス | `0.8 · p · (1 − v)^0.7 · u1 · (1 + 1.2 L)` | 再生速度 `0.75 + 0.6 v`、バンドパス中心 `1600 + 1600 v` Hz（Q 0.7） |
| 押し固める音（細かい） | 押し固める音・細（2.3 s）→ 同じバンドパス | `0.75 · p · v^0.6 · u1 · (1 + 1.2 L)` | 同上 |
| 重さの音 | ブラウンノイズ（3.7 s）→ ローパス | `0.3 · p · (0.6 + 0.8 v) · u2 · (1 + 2 L)` | ローパス `140 + 120 v` Hz |
| 雪しぶき | ホワイトノイズ（1.9 s）→ バンドパス → 左右 | `0.6 · p · l^1.3 · (0.4 + 0.6 v)` | 中心 `3500 + 1500 l` Hz、左右 `0.6 · sign(vx)` |

- `l = clamp(|vx| / sled.maxLateralSpeed, 0, 1)`（横へ動いた側の板の縁が雪を削る）。
- 急旋回中（002 REQ-SLED-20。`sled.dashTime > 0`）は、雪しぶきに 1.6、押し固める音（粗・細）に 1.3 を掛ける。
- 路面の固さのむら `u1 = 0.75 + 0.45 n(d / 1.7)`、`u2 = 0.7 + 0.6 n(d / 6.3 + 17)`。`n` は距離 `d` の 1 次元の値ノイズ（0..1、なめらか）。同じ場所では同じむらになる。
- 着地の沈み込み `L = s · exp(−t / landDecay)`（`s` は着地の強さ、`t` は着地からの時間）。
- 素材の長さを互いに割り切れない長さにし、再生速度も速さで変わるので、組み合わせの繰り返しは耳につきにくい。

#### 押し固める音の素材（`buffers.ts` の `fillCrunch`）
雪の粒がつぶれる細かい音（グレイン）を、ランダムな間隔で並べて作る。
- グレインの数：粗 70 個/s、細 420 個/s（間隔は指数分布）。
- 1 つのグレイン：長さ 1.5〜7 ms、ホワイトノイズを 2 次の共振フィルター（中心 900〜4800 Hz を対数で一様、Q 2〜7）に通し、0.3 ms で立ち上げて指数で減衰させる。大きさ `0.15 + 0.85 r³`（小さい粒が多く、ときどき大きい粒）。
- 固まりの割れ（粗のみ）：18% のグレインのあとに、4〜18 ms の間隔で 2〜5 個の小さいグレインを続ける（雪の表面が割れる「ザクッ」）。
- 沈み込み：大きい粒（大きさ 0.6 以上）に、120〜220 Hz の短い半波（8〜15 ms、大きさ × 0.25）を重ねる（「ギュッ」の重さ）。
- 雪鳴き（粗のみ）：1 秒に 2.2 回、700〜1300 Hz の短い音（25〜60 ms、わずかに上がる、2 倍音入り、大きさ 0.1）を重ねる（冷えた雪の「キュッ」）。
- グレインはバッファの終わりで頭へ折り返して書き、継ぎ目のないループにする。最後に平均を引き、ピークを 0.9 にそろえる。

#### ジェット音と風（REQ-AUDIO-08）
| 層 | 素材 → 処理 | カウントダウン | プレイ中・ゴールの後（`b` はブースト中なら 1） |
|---|---|---|---|
| 轟音 | ブラウンノイズ → ローパス | 音量 0.25、450 Hz | 音量 `0.35 + 0.45 v + 0.25 b`、`500 + 900 v + 900 b` Hz |
| タービン | 三角波 2 つ（1.007 倍ずらす）→ バンドパス | 音量 0.12、520 Hz | 音量 `0.10 + 0.06 v`、`(700 + 900 v)(1 + 0.15 b)(0.85 + 0.15 timeScale)` Hz |
| アフターバーナー | 押し固める音・粗を 0.35 倍の速さで → ローパス 1500 Hz | 0 | `0.5 b` |
| 風 | ホワイトノイズ → バンドパス（Q 1.5） | 0 | `windVolume · (0.15 + 0.85 v^1.5) · (浮いていれば 1.6)`、中心 `500 + 1500 v` Hz |
- ジェットの層は `jetVolume` を掛ける。一時停止・リザルト・タイトルでは、雪・ジェット・風をすべて `audio.pauseFade` で 0 にする。
- 値の変更は `setTargetAtTime`（時定数 0.05 s、浮いたときの雪は `airFade`）だけで行い、毎フレームノードを作らない。

### 一度だけ鳴る音（`cues.ts`、`voices.ts`）
キュー `{ kind, gain, pan, pitch }` を作り、`voices.ts` がノードを組み立てる。音量はすべて `cueVolume` を掛ける。ノイズはバッファの中のランダムな位置から鳴らし、毎回少し違う音にする。

| イベント・きっかけ | キュー | 音の作り | 強さ・左右・高さ |
|---|---|---|---|
| land | land | 低い正弦波 95→48 Hz（0.18 s）＋ローパスのノイズの「ドスッ」、押し固める音・細の 0.3 s、高い雪の舞う音（0.6 s） | 強さ `s = clamp(浮いた時間 / landAirMax, 0.25, 1)`。着地後の沈み込み `L` も始める |
| crash | crash | 正弦波 70→35 Hz、ローパスのノイズ（0.35 s）、金属的な倍音（340・870・1430 Hz、0.25 s） | `clamp(speedBefore / 50, 0.4, 1)` |
| smash | smash | 押し固める音・粗を 1.6 倍の速さで（0.5 s、破片）、低い音、高いノイズ | 1 |
| scrape | scrape | 押し固める音・細をバンドパス 1200 Hz と高いノイズで（0.25 s） | `clamp(push / 0.5, 0.3, 1)`、左右 `0.7 · side` |
| jump | jump | 短いクリック（踏み切り、1200 Hz）＋ 180 Hz の低い音＋上がる風（0.4 s） | 1 |
| hop | hop | 上がる風（0.3 s） | 0.5 |
| boost | boost | ローパスを 200→3000 Hz に開くノイズ（0.45 s）＋低い音 | 1 |
| boostEnd | boostEnd | ローパスを閉じるノイズ（0.4 s） | 0.5 |
| sharpTurn | carve | 押し固める音・細を 1.3 倍の速さでバンドパス 1500 Hz（0.35 s）＋高いノイズのしぶき（4000 Hz、0.4 s） | 0.8、左右 `0.6 · dir` |
| boostPad、surge | zip | のこぎり波 300→1200 Hz（0.25 s）＋風 | 1（surge は 0.6） |
| pickup（coin） | coin | 三角波と正弦波の 2 音（E6→B6、0.05 s ずらし、0.25 s で消える） | 高さ `2^(min(combo, coinStepMax) / 12)` |
| pickup（fuel） | fuel | 正弦波 400→1200 Hz の「ポワン」＋小さい鈴 | 1 |
| nearMiss | nearMiss | バンドパスを 600→3000→800 Hz と動かすノイズ（0.35 s）＋高い鈴（D7） | 左右 `0.8 · sign(障害物の x − ソリの x)` |
| trick | trick | ペンタトニックで上がる鈴の並び（`turns + 1` 音、0.07 s 間隔、最大 6 音） | 1 |
| カウントダウン 3・2・1 | count | 正弦波 880 Hz、0.12 s | 1 |
| GO! | go | 正弦波 1760 Hz、0.35 s | 1 |
| goal に入る | goal | 三角波の分散和音 C5・E5・G5・C6（0.09 s 間隔）、最後を伸ばす | 1 |
| result に入る | rank | S：上がる 4 音＋高い鈴、A：長三和音、B：2 音、C：低い 1 音（0.25 s 待ってから） | 1 |

- 同時に鳴るキューは `voiceLimit` 個まで。超えたら鳴らさない（land と crash は上限を 4 つ超えてもよい）。
- 浮いた時間は `Sfx` が `sim.airborne` の変化から数える（ゲーム内の時間ではなく描画の時間）。

### 調整値（tuning の `audio` セクションに追加）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `audio.sfxVolume` | 0.9 | 倍 | 効果音全体（コンプレッサーの後） |
| `audio.snowVolume` | 0.35 | 倍 | 雪を押し固めて進む音（巡航で BGM より約 3 dB 大きく聞こえる） |
| `audio.jetVolume` | 0.17 | 倍 | ジェット音（巡航で BGM と同じくらい、ブーストで大きく） |
| `audio.windVolume` | 0.25 | 倍 | 風の音 |
| `audio.cueVolume` | 0.8 | 倍 | 一度だけ鳴る音 |
| `audio.sfxSpeedLow` | 10 | m/s | これより遅いと、速さの割合 v が 0 |
| `audio.sfxSpeedHigh` | 65 | m/s | これより速いと、v が 1 |
| `audio.airFade` | 0.03 | s | 浮いたときに雪の音を消す時定数 |
| `audio.landAirMax` | 0.9 | s | この時間浮いていたら、着地の強さが最大 |
| `audio.landDecay` | 0.35 | s | 着地の沈み込みが消える時定数 |
| `audio.coinStepMax` | 7 | 半音 | コンボでコインの音を上げる上限 |
| `audio.voiceLimit` | 12 | 個 | 同時に鳴る一度だけの音の数 |

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-AUDIO-02 | unit | `bgmPlan`：タイトル・リザルトからのカウントダウンは頭から、プレイ中とゴールは full、リザルトは duck、タイトルは止める |
| REQ-AUDIO-03 | unit | `bgmPlan`：一時停止で止め、一時停止からのカウントダウンは続きから |
| REQ-AUDIO-04 | unit | 調整値が 0..1 の範囲で、duck が full より小さい |
| REQ-AUDIO-05 | unit / e2e | `SettingsStore` の保存と読み込み（保存できない環境を含む）。ボタンで切り替わり、再読み込みしても保たれ、押しても画面が変わらない |
| REQ-AUDIO-01 | e2e / manual | 既存の E2E（エラーが出ない）。実機で鳴る |
| NFR-AUDIO-01 | unit | 音声ファイルが 2.5MB 以下 |
| REQ-AUDIO-06 | unit / manual | `snowMix`：速いほど擦れる音が大きく明るい、粗から細へ移る、浮くと 0、スローで暗い、横の速さでしぶきとその左右。`fillCrunch`：同じ種で同じ、範囲内、細のほうが粒が多い |
| REQ-AUDIO-07 | unit / manual | `landStrength`：浮いた時間で強くなり、上限がある。沈み込みが時間で消える |
| REQ-AUDIO-08 | unit / manual | `jetMix`：カウントダウンはアイドリング、速いほど大きく高い、ブーストで大きい、止まった画面で 0 |
| REQ-AUDIO-09, 10 | unit / manual | `cuesForEvent`：すべてのイベントに音がある、衝突の強さ、左右、コンボで高くなり上限で止まる |
| REQ-AUDIO-11 | unit / manual | `countdownCue`、`rankCue` |
| REQ-AUDIO-12 | unit / e2e / manual | 調整値の範囲。既存の E2E（音を鳴らしてもエラーが出ない） |
| NFR-AUDIO-02 | unit / manual | 素材の生成が決まった長さで、0 でない。実機の FPS |

## 実装時の補足
- 加工の結果: 頭の無音 0.74 秒を切り、178.12 秒までの 177.4 秒にした（終わりに 0.05 秒のフェードアウトを付け、ループのつなぎ目のノイズを防ぐ）。2回測るラウドネスの正規化で、仕上がりは −16.4 LUFS、ピーク −3.3 dBTP、MP3 96kbps ジョイントステレオで 2,129,397 バイト（約 2.0 MB）
- 読み込み: `Bgm` は 3D モデルの読み込み（`factory.preload`）のあとに作るので、ゲームの開始は待たせない。`preload = 'auto'` で後から読み込み、ストリーミングで流す
- 確認: Chromium で、カウントダウンのあと再生位置が進み、音量の Gain が 0.6（bgmVolume）、音のボタンで消すと 0 になることを確かめた
- 手動検証が必要: 実機（特に iPhone の Safari）で、最初の操作のあとに鳴ること、音量の大きさ、マナーモードのときの扱い、アプリの切り替えから戻ったときの再開
- 効果音の音量: OfflineAudioContext で筋書きを描き出して測り、snowVolume 0.9 → 0.35、jetVolume 0.45 → 0.17 にした（BGM はゲーム内で約 −26 dBFS RMS。雪は巡航で約 −23.5、全体で約 −20）。スマホのスピーカーは低い音が出にくく、雪の高い音が目立ちやすいので、雪は控えめにした
- 素材の生成: PC で合計約 77 ms（1 種類あたり 6〜21 ms）。最初の操作の中で作ると反応が遅れるので、起動後に 1 種類ずつ作る（`Sfx.prepare`）
- 手動検証が必要: 実機で、雪を押し固める音の質感（粗い粒から細かい音への移り変わり、雪鳴き）、横ダッシュのしぶき、着地の重さ、ジェット音、各イベントの音、BGM とのバランス、FPS
