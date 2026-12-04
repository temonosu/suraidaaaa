---
id: 007-game-flow-ui
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 007 ゲームフロー・UI — 設計

## 概要
画面の状態遷移を、DOM に依存しない純粋な `flow.ts`（状態とイベントから次の状態を返す）で表し、`core/App.ts` がそれを使って sim・描画・UI をつなぐ。
UI はすべて `#ui` の中の DOM で作る。`#ui` は `pointer-events: none` なので、スワイプは下の `#app` に届く。

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-FLOW-01, 02, 04, 07, 09 | `core/flow.ts` の `nextPhase`、`core/App.ts` |
| REQ-FLOW-03 | `ui/Hud.ts` |
| REQ-FLOW-04 | `GameSim` の `finished`、`finishTime`（ゴールの前後区間をソリの前端が越えたとき） |
| REQ-FLOW-05 | `sim/scoring/finalScore.ts` |
| REQ-FLOW-06 | `ui/screens.ts` の `ResultScreen` |
| REQ-FLOW-08 | `ui/storage.ts`（`localStorage` を try/catch で包む） |
| REQ-FLOW-10 | `SwipeInput.onSwipe` だけで遷移する |

## 状態遷移
```
          swipe            3s              goal            1.6s
 title ─────────▶ countdown ───▶ playing ─────────▶ goal ─────────▶ result
   ▲                 │  ▲           │  ▲                              │ │
   │                 │  │           │  │                              │ │
   │        hidden ▼  │ swipe   hidden ▼ │ swipe                        │ │
   │              paused（再開先を覚える）                              │ │
   │                                                    swipe → (右) ─┘ │ → countdown（リトライ）
   └────────────────────────────────────────────── swipe ← (左) ────────┘
```
```ts
export type Phase = 'title' | 'countdown' | 'playing' | 'paused' | 'goal' | 'result';
export type FlowEvent =
  | { type: 'swipe'; dir: -1 | 1 } | { type: 'tick'; dt: number }
  | { type: 'hidden' } | { type: 'goal' };
export interface FlowState { phase: Phase; timer: number; resumeTo: 'countdown' | 'playing' | null }
export function nextFlow(s: FlowState, e: FlowEvent, t: FlowTuning): FlowState;   // 純粋
```
- `App` は `nextFlow` の結果を見て、フェーズが変わったときに副作用（sim の作り直し、画面の切り替え、入力の有効化、保存）を行う。
- 入力の有効化：`playing` のときだけ `SwipeInput.setEnabled(true)`。
- sim を進めるのは `playing` と `goal`（`goal` 中は操作なしで走り続け、スローにする）。

## 最終スコア（`finalScore.ts`）
```
clearBonus = score.clearBonus（1000）
timeBonus  = max(0, round((parTime - time) * score.timeBonusPerSecond))（100点/秒）
total      = points + clearBonus + timeBonus
rank       = total ≥ S ? 'S' : total ≥ A ? 'A' : total ≥ B ? 'B' : 'C'
```
ステージ1のしきい値は S 25000 / A 15000 / B 9000（実機で調整）。
- 決め方（2026-12-04、実装時）：sim で試走させると、隙間を正確にたどる自動操作で約 35,000 点（57 秒、衝突 0）、まったく操作しないと約 7,700 点（90 秒、衝突 15）になった。操作しないと B に届かず、完璧に近いと S になるよう置いた。
- 011（坂とカーブ）を入れたあとの試走：自動操作で約 34,000 点（52 秒）、操作しないと約 8,450 点（86 秒）。B を 9000 に上げた。

## 画面（DOM）
| 画面 | 内容 |
|---|---|
| タイトル | ゲーム名「ジェットソリ（仮）」、ステージ名、自己ベスト（スコアとランク）、点滅する「← 左右にスワイプしてスタート →」 |
| カウントダウン | 画面中央に大きく 3 / 2 / 1 / GO! |
| HUD | 上端：進み具合のバー。上段左：タイム `00:42.31`、上段右：スコア。中央上：コンボ `×12 COMBO`（倍率も）。下段左：速度 `162 km/h`。下段：ブーストゲージ（満タン付近で光る） |
| ゴール | 中央に「GOAL!」 |
| リザルト | ランク（大）、タイム、最終スコア、内訳の表、NEW BEST!、下に「← タイトル　　リトライ →」 |
| 一時停止 | 「一時停止中」「スワイプで再開」 |
- 文字は 14px 以上、白文字に濃い縁取り（`text-shadow`）。
- HUD の更新は毎フレームだが、値が変わったときだけ `textContent` を書き換える。

## テスト用ステージ
URL に `?stage=test` を付けると、長さ 400m の短いステージ（`src/data/stages/test.json`）で遊べるようにする。E2E テストでゴールとリザルトまで確かめるため。通常のプレイには影響しない。

## 実装時の補足（2026-12-04）
- `App` はフェーズを `body[data-phase]` に書き出す。E2E テストはこれを見て遷移を待つ。
- ゲーム内の時間（タイム）はスローを反映した sim の時間。ゴール後も sim は `goalTimeScale` 倍で進むが、タイムは `finishTime` で確定する。
- 一時停止からカウントダウンへ戻るときは、カウントダウンを最初からやり直す。
- 自己ベストは `localStorage` のキー `jet-sled:best:<ステージID>` に保存する。保存できないときはメモリに持ち、そのページを開いている間は表示できる。
- HUD のコンボは `×12 COMBO  1.5x` の形で、2 以上のときだけ出す。
- 画面の文字は、すべてスワイプの案内だけにし、ボタンは置かない。PC ではマウスのドラッグでも操作できる。
- `?stage=test` のテスト用ステージは 400m、巡航速度 60m/s（実プレイで約 11 秒）。
- ページのアイコンは空（`data:,`）にして、favicon の 404 がコンソールエラーにならないようにした。

## 調整値（tuning の `flow`・`score` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `flow.countdown` | 3 | s | カウントダウンの長さ |
| `flow.goalDuration` | 1.6 | s | ゴールからリザルトまで |
| `flow.goalTimeScale` | 0.35 | 倍 | ゴール演出中の時間の進み |
| `score.clearBonus` | 1000 | 点 | クリアボーナス |
| `score.timeBonusPerSecond` | 100 | 点/s | 基準タイムより1秒速いごとの得点 |

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-FLOW-01 | e2e | タイトルが表示され、スワイプでカウントダウンになる |
| REQ-FLOW-02 | unit, e2e | 3秒で playing に遷移。カウントダウン中は入力無効 |
| REQ-FLOW-03 | e2e | HUD の各要素が表示され、時間が進む |
| REQ-FLOW-04 | unit, e2e | ゴールでタイムが確定し、操作が無効になる |
| REQ-FLOW-05 | unit | スコアの計算とランクの境界 |
| REQ-FLOW-06 | e2e | テスト用ステージでリザルトまで進み、内訳が表示される |
| REQ-FLOW-07 | unit, e2e | 右でリトライ、左でタイトル |
| REQ-FLOW-08 | unit | 保存と読み込み。localStorage が例外を投げても動く |
| REQ-FLOW-09 | unit | hidden で paused、スワイプで元の状態に戻る |
| REQ-FLOW-10 | e2e | E2E の全遷移をマウスのドラッグ（スワイプ）だけで行う |
| NFR-FLOW-01 | manual | 実機で読める |
