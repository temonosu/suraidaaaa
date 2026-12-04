---
id: 004-stage-generation
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-04
---

# 004 ステージ生成 — 設計

## 概要
ステージ全体（約 2.8km）の配置を **開始時に一度だけ** 生成し、距離順に並んだ `Entity` の配列として sim が持つ。
生成は「列（row）」単位で進める。各列で、前の列の隙間から届く範囲に次の隙間の中心を決め、その隙間を塞がないように障害物を置く。

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-STAGE-01 | `sim/stage/stageDef.ts` の `parseStageDef` |
| REQ-STAGE-02 | `sim/random.ts`（mulberry32）、`generateStage` |
| REQ-STAGE-03 | `SegmentDef`、`segmentAt(def, distance)` |
| REQ-STAGE-04 | `generateStage` の隙間の選び方、`freeIntervals` |
| REQ-STAGE-05 | `startClear`、`goalClear`、ゴールゲートの配置 |
| REQ-STAGE-06 | 隙間の中へのコイン列・燃料・ジャンプ台・加速パネルの配置 |
| REQ-STAGE-07 | 置くときに `|x| + 半幅 ≤ roadHalfWidth` を確認 |
| REQ-STAGE-08 | `render/game/Scenery.ts`（001 の `buildTileLayout` を移して再利用） |

## モジュール構成
| ファイル | 層 | 責務 |
|---|---|---|
| `src/sim/random.ts` | sim | シード付き疑似乱数 |
| `src/sim/stage/stageDef.ts` | sim | 型と `parseStageDef`、`segmentAt` |
| `src/sim/stage/entity.ts` | sim | `Entity` の型 |
| `src/sim/stage/footprint.ts` | sim | アセットの当たり判定から、上から見た矩形（幅・奥行）を求める（005 と共用） |
| `src/sim/stage/generateStage.ts` | sim | 配置の生成 |
| `src/data/stages/stage1.json` | data | 最初のステージ「雪の住宅街」 |
| `src/render/game/sceneryLayout.ts` | render | 背景タイルの配置（001 の `buildTileLayout` を移動） |
| `src/render/game/Scenery.ts` | render | 背景タイルをソリの距離に合わせて並べる |

## データ構造
```ts
export interface StageDef {
  id: string; name: string; seed: number;
  length: number;                 // m（ゴールの位置）
  parTime: number;                // s（タイムボーナスの基準）
  rank: { S: number; A: number; B: number };  // スコアのしきい値
  segments: SegmentDef[];         // from の昇順。最後の to は length 以上
}
export interface SegmentDef {
  from: number; to: number;       // m
  cruiseSpeed: number;            // m/s
  rowSpacing: [number, number];   // 列の間隔の範囲（m）
  obstacleChance: number;         // 列に障害物を置く確率
  maxObstacles: number;           // 1列の最大数（1〜3）
  obstacles: Partial<Record<ObstacleAssetId, number>>;  // 種類と重み
  coinChance: number; fuelChance: number; rampChance: number; boostPadChance: number;
}
export type EntityKind = 'obstacle' | 'coin' | 'fuel' | 'ramp' | 'boostPad' | 'goal';
export interface Entity {
  readonly id: number;            // 配列の添字と同じ
  readonly kind: EntityKind;
  readonly asset: AssetId;
  readonly x: number;             // 中心の横位置
  readonly d: number;             // 中心の距離（m）。ワールド z = -d
  readonly rotY: 0 | 1;           // 1 なら 90 度回転（幅と奥行を入れ替える）
  // 以下は sim が書き換える状態（005, 006）
  hit: boolean;                   // 衝突済み・取得済み
  hitTime: number;                // 衝突・取得した時刻（演出用）
  minGap: number;                 // 横を通過中の最小の隙間（ニアミス判定用）
  passed: boolean;
}
```

## アルゴリズム（`generateStage`）
```
rng = mulberry32(def.seed)
gapCenter = 0
d = startClear
while d < length - goalClear:
  seg = segmentAt(d)
  d += lerp(seg.rowSpacing, rng())
  reach = maxLateralSpeed * reachFactor * (rowSpacing / seg.cruiseSpeed)   // 前の列から横に動ける距離
  gapCenter = clamp(gapCenter + (rng()*2-1) * reach, -limitGap, +limitGap)
  if rng() < seg.obstacleChance:
     n = 1 + floor(rng() * seg.maxObstacles)
     n 回：重み付きで種類を選び、x を道幅内でランダムに選ぶ。
           隙間 [gapCenter - gapHalf, gapCenter + gapHalf] と重なる、他の障害物と重なる、
           道幅からはみ出す → 選び直し（最大 8 回。だめなら置かない）
     （軽トラ・乗用車は道の端に沿わせ、rotY=0。自販機は端に寄せて置く）
  隙間の中に取得物・ギミックを置く：
     rng() < rampChance     → ジャンプ台（gapCenter、列の手前 6m）
     else rng() < boostPadChance → 加速パネル
     rng() < coinChance     → コインを gapCenter に沿って 3〜5 枚（間隔 4m）
     rng() < fuelChance     → 燃料
d = length → ゴールゲート（x=0）
```
- `gapHalf = sled.halfWidth + gapMargin`（初期値 0.4 + 0.5 = 0.9m、隙間 1.8m）。
- `limitGap = roadHalfWidth - gapHalf`。
- `reachFactor` = 0.5（安全側。実機で調整する）。
- 抜け道の検査関数 `freeIntervals(row, roadHalfWidth)`：列の障害物で塞がれていない区間を返す。テストで「各列に gapHalf*2 以上の区間がある」ことを確かめる。

## 011 による拡張
- ステージ定義に任意の `course`（カーブと坂）が加わった。形と検証は [011 design](../011-course-shape/design.md) を参照。
- 配置の生成は道に沿った座標のままで、カーブの影響を受けない。列の間に横へ動ける距離は、坂で変わる巡航速度（`cruiseSpeed × cruiseFactor`）で計算する。

## 背景（REQ-STAGE-08）
- 001 の `buildTileLayout` を `render/game/sceneryLayout.ts` に移し、デモシーンとゲーム画面の両方から使う。
- 道幅は `sled.roadHalfWidth` に合わせる。電柱・塀・家・自販機は、道幅の外側に置く（自販機を道路側にはみ出させるのはステージの障害物で行う）。
- `Scenery.update(distance)`：表示範囲 [distance − behind, distance + fogFar] を覆うタイル番号を計算し、`z = -(index × tileLength)` を起点に配置する。タイルはスロット（番号 mod 枚数）で使い回し、番号が変わったスロットだけ並べ直す。

### 実装時の補足（2026-12-04）
- 背景の横位置（道の端からの距離）：塀・生け垣の中心 1.2m、家の手前の面 1.5m、電柱 0.25m、自販機 0.45m（90度回して道路に向ける）、カーブミラー 0.45m。道の端から塀までの間は雪の路肩になる。
- 背景の各アセットの横方向の半幅は `sceneryLayout.ts` の `SCENERY_HALF_WIDTH` にまとめ、道幅の外側に収まることをテストで確かめる。路面標示（「止まれ」）は道路の上に描くので対象外。
- ゴールゲートは道をまたぐ門なので、REQ-STAGE-07（道幅の内側）の対象外とする。柱は道の外側（x = ±4.0）に立つ。
- 取得物の置き方：コインは列の距離を中心に `coinSpacing` 間隔で並べ、燃料は列と次の列の中間（列の間隔の最小値の半分だけ先）に置く。ジャンプ台・加速パネルは道幅に収まるように横位置を丸める。
- 道路端に沿わせる障害物（軽トラ、乗用車、自販機）は、左右どちらかの端にぴったり寄せる。
- 塀・生け垣・電線（長さ可変）は、glTF の部品の長さ（001 の `moduleLength`）がわかれば、その長さに近い区間に分けて並べる（区間の数 = `round(長さ / 部品の長さ)`、ただし 011 の `scenerySplit` 以下になる数以上）。1 区間をそのまま引き伸ばすと、ブロックの模様が伸びてしまうため。部品の長さが 1 以下（仮アセット）のときは、これまでどおり `scenerySplit` で分ける（2026-12-04 追加）。

## 調整値（tuning の `stage` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `stage.startClear` | 120 | m | スタート直後の障害物なし区間 |
| `stage.goalClear` | 80 | m | ゴール手前の障害物なし区間 |
| `stage.gapMargin` | 0.5 | m | 隙間の、ソリの半幅に加える余裕（片側） |
| `stage.reachFactor` | 0.5 | 倍 | 列間で横に動ける距離の安全率 |
| `stage.coinSpacing` | 4 | m | コインの間隔 |
| `scenery.tileLength` | 60 | m | 背景タイル1枚の長さ |
| `scenery.behind` | 20 | m | ソリの後方に並べておく背景の長さ |
| `scenery.fogNear` / `scenery.fogFar` | 35 / 120 | m | フォグの範囲。`fogFar` より先の背景は並べない |

## 最初のステージ（`stage1.json`）
| 区間 | 距離 | 巡航速度 | 列の間隔 | 障害物の確率 | 主な障害物 |
|---|---|---|---|---|---|
| 導入 | 0–700 | 38 | 34–46 | 0.55 | カラーコーン、ゴミ集積所、自転車 |
| 中盤 | 700–1700 | 44 | 26–36 | 0.8 | 乗用車、軽トラ、工事看板、自販機 |
| クライマックス | 1700–2700 | 52 | 20–28 | 0.95 | 全種類、1列に最大3つ |
| ゴール前 | 2700–2850 | 55 | — | 0 | — |
- 長さ 2850m、基準タイム 58s（011 で坂を入れたあと、62s から変更）。平均速度 約 46〜50m/s で約 60 秒（product.md「約60秒」）。

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-STAGE-01 | unit | stage1.json が読める。欠落・区間の重なり・長さ 0 でエラー |
| REQ-STAGE-02 | unit | 2回生成して完全一致。シードを変えると変わる |
| REQ-STAGE-03 | unit | 区間ごとの障害物の数の傾向（後半ほど多い）、segmentAt |
| REQ-STAGE-04 | unit | 全列に 1.8m 以上の隙間。隣の列の隙間まで届く |
| REQ-STAGE-05 | unit | 最初と最後の区間に障害物がない。終端にゴール |
| REQ-STAGE-06 | unit | 取得物が隙間の中にある。各種が1つ以上出る |
| REQ-STAGE-07 | unit | 全エンティティが道幅の内側 |
| REQ-STAGE-08 | unit, manual | 背景の配置がすべて道幅の外側 |
| NFR-STAGE-01 | unit | 生成時間 |
