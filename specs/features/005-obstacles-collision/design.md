---
id: 005-obstacles-collision
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 005 障害物・衝突 — 設計

## 概要
sim に、1プレイ分の状態をまとめる `GameSim` を置く。`GameSim.step` がソリ（002）を進め、当たり判定を行い、イベントを出す。
006・007 はこの `GameSim` を拡張する。描画は `EntityView` が、全配置物をアセットごとのインスタンス群として最初に並べ、状態が変わったものだけ更新する。

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-OBS-01 | `sim/collision/collide.ts` の `overlapsXZ`、高さの比較 |
| REQ-OBS-02 | 前後方向は [前ステップの距離, 今の距離] を含む区間で判定 |
| REQ-OBS-03 | `GameSim.step` → `applyCrash`、`entity.hit = true`、イベント `crash` |
| REQ-OBS-04 | `render/game/EntityView.ts` の跳ね飛ばし |
| REQ-OBS-05 | 球と矩形の距離による判定、イベント `pickup` |
| REQ-OBS-06 | `cursor`（距離順の配列での走査開始位置）と `lookAhead` |
| REQ-OBS-07 | `EntityView`（`createInstanced` をアセットごとに1つ） |

## モジュール構成
| ファイル | 層 | 責務 |
|---|---|---|
| `src/sim/collision/collide.ts` | sim | 矩形どうし、矩形と円の判定 |
| `src/sim/game/events.ts` | sim | `GameEvent` の型 |
| `src/sim/game/GameSim.ts` | sim | 1プレイ分の状態と `step` |
| `src/render/game/EntityView.ts` | render | 配置物の描画 |

## インターフェース
```ts
// sim/game/events.ts
export type GameEvent =
  | { type: 'crash'; entityId: number; speedBefore: number }
  | { type: 'pickup'; entityId: number; kind: 'coin' | 'fuel' }
  | ...（006・007 で追加）;

// sim/game/GameSim.ts
export class GameSim {
  readonly stage: StageDef;
  readonly entities: Entity[];
  readonly sled: SledState;
  readonly prevSled: SledState;    // 描画の補間用
  time: number;                     // プレイ開始からの時間（s）
  readonly events: GameEvent[];     // step ごとに溜まる。描画側が読んだら clear する
  constructor(stage: StageDef, tuning: Tuning);
  step(input: InputFrame, dt: number): void;
}
```

## 当たり判定
- 上から見た矩形（footprint）：004 の `footprint(asset, rotY)` が `{ halfW, halfD, height }` を返す。円柱は半径を半幅・半奥行とする（安全側で矩形扱い）。
- ソリ：`halfW = sled.halfWidth`、`halfD = 0.9`（長さ 1.8m）、高さ方向は `y`（006 のジャンプ。地上では 0）。
- 前後方向の区間：ソリは `[prevDistance - halfD, distance + halfD]`、障害物は `[d - halfD, d + halfD]`（REQ-OBS-02）。
- 衝突の条件：横の区間と前後の区間が両方重なり、`sledY < height`。
- 取得物：球の中心 `(x, d)` と、ソリの矩形との最短距離 ≤ 半径。
- 走査：`entities` は距離順。`cursor` は「ソリの後端より後ろに抜けた最初の要素」を指し、そこから `distance + lookAhead`（初期値 10m）までだけを調べる（REQ-OBS-06）。

## 描画（EntityView）
- 生成時に、エンティティをアセットごとに分け、`createInstanced(asset, 数)` を1つずつ作る（ステージ1では 10 種類程度、色ごとに分かれても 25 ドローコール前後）。
- 全インスタンスの変換を最初に一度だけ設定する（障害物は動かないため）。
- 毎フレーム更新するのは次だけ。
  - 表示範囲内のコインの回転
  - 衝突済みの障害物の跳ね飛ばし：`t = time - hitTime`。`t < knockDuration` の間、前方へ `speedBefore * 0.6`、上へ放物線、横はソリと反対側へ、回転を加える。終わったら大きさ 0 にして隠す
  - 取得済みの取得物：大きさ 0 にして隠す
- ワールド座標：`z = -d`。

## 実装時の補足（2026-12-04）
- `GameSim` のコンストラクタは `(stage, tuning, entities?)`。`entities` を渡さなければ `generateStage` で作る（テストでは配置を直接渡す）。
- 走査の `cursor` は「ソリの後端より後ろに抜け、かつ判定が済んだ（取得物、または passed / hit の障害物）」要素を越えて進める。前方の打ち切りは `距離 − 最大の半奥行 > ソリの前端 + lookAhead`。
- 取得物の判定は、ソリの掃引範囲（前後に伸ばした矩形）と円の距離で行う（1ステップで大きく進んでも取りこぼさない）。
- 跳ね飛ばしは `EntityView.handleEvent`（crash / smash）で速さと飛ぶ向き（ソリと反対側）を覚え、`update` で前方・上・横へ動かし、回しながら最後の 3 割で縮めて消す。回転と縮小のため、`ModelFactory` のインスタンス群に `setMatrix(index, matrix)` を足した。
- 取得物は地面から 0.5m 浮かせて描く（当たり判定は上から見た円なので高さは使わない）。

## 調整値（tuning の `collision` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `collision.sledHalfLength` | 0.9 | m | ソリの当たり判定の半分の長さ（assets.md 1.8m） |
| `collision.lookAhead` | 10 | m | 判定対象にする前方の距離 |
| `collision.knockDuration` | 1.2 | s | 跳ね飛ばし演出の長さ |
| `collision.knockUpSpeed` | 7 | m/s | 跳ね飛ばしの上向きの初速 |
| `collision.coinSpin` | 4 | rad/s | コインの回転速度 |

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-OBS-01 | unit | 正面から当たる／横にずれていれば当たらない／90度回転した車の幅／ジャンプ中（y が高い）は当たらない |
| REQ-OBS-02 | unit | 1ステップで薄いカラーコーンを越える速度でも衝突する |
| REQ-OBS-03 | unit | 衝突で減速・イベント・hit。同じ障害物で2回目は減速しない |
| REQ-OBS-05 | unit | コインと燃料の取得とイベント。取得済みは消える |
| REQ-OBS-06 | unit | ステージ後半の障害物は、ソリが近づくまで判定されない（cursor の位置） |
| REQ-OBS-07 | unit | EntityView がアセットごとに1つのインスタンス群を作る |
| REQ-OBS-04 | manual | 跳ね飛ばしの見た目 |
| NFR-OBS-01 | unit | 1ステップの時間 |
