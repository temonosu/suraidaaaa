---
id: 004-stage-generation
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-05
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
| REQ-STAGE-09, 10 | `render/game/town.ts`（タイルの種類、横道の場所。純粋）、`sceneryLayout.ts` の `buildTileLayout(…, kind)`、`Scenery`（種類ごとのインスタンスの割り当て）、`CourseGround`（土手の切れ目と横道の路面） |
| REQ-STAGE-11 | `town.ts`（`'shops'` の区画、`houseVariant`）、`sceneryLayout.ts`（商店の並び、正面を道路へ向ける）、`Scenery`（一軒家を種類に差し替え、インスタンスを詰めて置く） |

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
- 道の分岐（011 REQ-COURSE-12。2026-12-04 追加）：分かれきった区間では左右の道それぞれに列を置き、広げる・寄せる区間には置かない。置き方と `StageRow` の `center`・`lane` は [011 design「道の分岐と合流」](../011-course-shape/design.md) を参照。陸橋・立体交差と分岐の区間のタイルには横道を作らない。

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

## 交差点と横道、区画の変化（REQ-STAGE-09, 10。2026-12-04 追加）
オーナーの選択で「見た目で街にする」。走る道（sim のコース、障害物、当たり判定）は変えず、背景と地面だけを変える。

### タイルの種類（`town.ts`、純粋）
- 背景はこれまでどおり長さ `scenery.tileLength`（60m）のタイルで並べる。タイル番号 `n` ごとに、ハッシュ（`hash(n, k)`。ステージに関係なく決まった値）で種類 `TileKind` を決める。
  - `street: { left: boolean; right: boolean }`：タイルの奥の端に横道があるか。左右それぞれ `scenery.streetRate` の確率。両方あれば十字路、片方なら T字路、なしなら横道のないタイル
  - `lot: { left: LotKind; right: LotKind }`：`'houses'`（家並み）、`'parking'`（月極駐車場。確率 `scenery.parkingRate`）、`'park'`（小さな公園。確率 `scenery.parkRate`）
  - `apartment`：家並みの中でアパートにする枠（左右それぞれ、なし、または 0〜3 番目）
  - `vending`：自販機を置く側と位置（なしもある）
- 横道の場所：タイル `n` の横道は、道に沿った距離 `[n × tileLength + tileLength − 0.5 − streetWidth, n × tileLength + tileLength − 0.5]` を横切る。`streetCut(s, side)`：横道の中で 1、外へ 1m かけて 0 になる（土手の切れ目に使う）。

### 配置（`buildTileLayout(tileLength, roadWidth, kind)`）
- 種類を省くと、これまでと同じ（両側に横道、両側とも家並み）。デモシーン（001）はこれを使う。
- 走る道沿い（塀・生け垣、家並み、電柱と電線）はこれまでどおり。ただし、横道のない側の塀・生け垣は、タイルの端まで途切れずに続ける。
- 区画：
  - 家並み：塀・生け垣の外に、12m ごとに一軒家（色違い）。`apartment` の枠だけアパート。その奥にも一軒家を1列（街区が空いて見えないように。位置は「店と家のバリエーション」）
  - 月極駐車場：塀の代わりに低い生け垣はなし（入口が開いている）。道の端から 6m の所に、乗用車と軽トラ（障害物のモデルを背景として使う。当たり判定なし）を、道に直角に 2.8m 間隔で並べる。奥に一軒家を1列
  - 小さな公園：生け垣で囲み、中に木（`env.tree`）を数本
- 横道（その側に横道があるとき）：
  - 横道の両側に、横道に沿って（90 度回した）塀を `scenery.streetLength` m まで、その外に横道を向いた一軒家を、走る道の端から 16m の所から 10m ごとに並べる
  - 横道の奥側の端に、電柱を 25m ごとに立て、電線を張る（90 度回す）
  - 交差点の角（走る道の端）にカーブミラー、横道の道路寄りに「止まれ」（横道から走る道へ向く）
- 長さ可変の部品を 90 度回して置くとき、分ける向き（`splitLongPlacements`）は横（x）にし、坂に沿った前後の傾きは掛けない（横道は道の横方向で、高さは同じ）。

### 店と家のバリエーション（REQ-STAGE-11。2026-12-04 追加）
- 区画の種類に `'shops'`（商店。確率 `scenery.shopsRate`）を足す。
  - 手前（タイルの手前の端から 9m）にコンビニ（`env.convenience-store`）を、道の端から 7.8m の所に置く。前は駐車できる空き地。15m の路肩に自販機。
  - 19m から 7.2m ごとに、昔ながらの商店（`env.shop-retro`）を並べる。塀はなし。奥に一軒家を1列。
- 家・店・アパート・自販機のモデルは正面が −Z。走る道沿いのものは正面を道路へ向ける（右側は +90 度、左側は −90 度）。横道沿いの家は横道へ向ける（横道の手前側は 0 度、奥側は 180 度）。
- 一軒家の種類：配置の `env.house` を、置くときに `HOUSE_VARIANTS`（`env.house`、`env.house-warm`、`env.house-modern`、`env.house-japanese`、`env.house-compact`）のどれかに差し替える。`houseVariant(n, side, i, prev)` はタイル番号、側、その側での順番から決まり、前の家と同じ種類にしない。色合い（ティント）は `env.house` のときだけ付ける。
- 家の大きさ（道を向けた一軒家は奥行の半分 4.9m、横の半幅 4.1m まで）に合わせ、並びを変えた：
  - 走る道沿いの家：道の端から 6.5m（家の中心）、12m ごと。アパートは 5.7m
  - 奥の家並み：道の端から 17m。駐車場の奥は 14m
  - 横道の家並み：走る道の端から 16m の所から 10m ごと（走る道沿いの家と重ならない）。横道の端から家の中心まで 6.4m
  - 奥の家並み・公園の木・店は、前のタイルの横道の家並み（タイルの手前の端から 10.8m まで）と重ならないよう、15m（木は 13m）より奥に置く。横道があれば、その手前 11.5m まで
- `env.house` の大きさ（`SCENERY_FOOTPRINT`）は、どの種類でも収まる大きさ（4.1 × 4.9）にする。

### 背景のインスタンス（`Scenery`）
- アセットごとのインスタンス群を、スロットごとに「どの種類でも足りる数」（種類ごとの数の最大）だけ確保する。一軒家の種類は、どれも一軒家の数だけ確保する。
- タイルが入れ替わったら、表示範囲の全タイルの配置を、インスタンスの先頭から詰めて置き直し、使う数だけを描く（`InstancedModel.setCount`）。使わないインスタンスの頂点の処理をしない（2026-12-04 変更。前は余りを大きさ 0 にして隠していた）。色合いもそのとき付け直す。
- 種類ごとの配置は最初に作っておく（種類の組み合わせは有限。毎フレームの生成はなし）。

### 地面（`CourseGround`。012 REQ-SNOW-05 の土手）
- `buildBankedGround` に `streetCut` を渡し、横道の所では、土手、一段高い道の外の雪、吹きだまりの高さに `(1 − streetCut)` を掛ける（道の端の道路の起伏はそのまま）。横道の所は道路と同じ高さに下がる。
- 横道の路面：横道ごとに、走る道の端から `streetLength` m まで、道路と同じ雪の路面のマテリアルで帯を作る（1つのメッシュにまとめる）。高さは地面の上 2cm。`track` 属性は（横位置、道に沿った距離）。
- 地面の行は `course.roadStep`（2m）ごとなので、横道の幅（5m）は 2〜3 行で表す。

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
| `scenery.streetRate` | 0.55 | 確率 | タイルの片側に横道がある確率（左右それぞれ） |
| `scenery.streetWidth` | 5 | m | 横道の幅 |
| `scenery.streetLength` | 48 | m | 横道の路面と家並みの長さ（走る道の端から） |
| `scenery.parkingRate` | 0.15 | 確率 | 区画が月極駐車場になる確率 |
| `scenery.parkRate` | 0.12 | 確率 | 区画が小さな公園になる確率 |
| `scenery.shopsRate` | 0.14 | 確率 | 区画が商店（コンビニと昔ながらの店）になる確率（REQ-STAGE-11） |

## 最初のステージ（`stage1.json`）
| 区間 | 距離 | 巡航速度 | 列の間隔 | 障害物の確率 | 主な障害物 |
|---|---|---|---|---|---|
| 導入 | 0–840 | 38 | 34–46 | 0.55 | カラーコーン、ゴミ集積所、自転車 |
| 中盤 | 840–1750 | 44 | 26–36 | 0.8 | 乗用車、軽トラ、工事看板、自販機 |
| ひと息 | 1750–2310 | 46 | 32–42 | 0.45 | カラーコーン、ゴミ集積所、自転車、車。ジャンプ台 0.18、ブースト板 0.18、コイン 0.75 |
| 中盤 2 | 2310–3430 | 48 | 24–32 | 0.88 | 中盤と同じ＋ゴミ集積所 |
| クライマックス | 3430–4830 | 52 | 20–28 | 0.95 | 全種類、1列に最大3つ |
| ゴール前 | 4830–4970 | 55 | — | 0 | — |
- 長さ 4970m、基準タイム 92s（ADR 0009 で 7100m・130s から 0.7 倍に縮めた。ADR 0007 では 2850m・58s から 7100m・130s にした。試走は 011 design）。約1分半〜2分（product.md「約1分45秒」）。巡航速度・列の間隔・確率は変えていないので、配置の数は約 0.7 倍になる。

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
| REQ-STAGE-09 | unit, manual | タイルの種類は決まった値で、十字路・T字路・横道なしがすべて出る。どの種類でも背景が道幅の外側（90 度回した塀は長さの半分を横の幅とする）。横道の側だけに横道の背景がある。streetCut は横道の中で 1、外で 0。土手と道の外の雪が横道の所で道路の高さに下がる。横道の路面の帯ができる |
| REQ-STAGE-10 | unit, manual | 区画の種類（家並み、駐車場、公園）がすべて出る。駐車場には車、公園には木がある |
| REQ-STAGE-11 | unit, manual | 商店の区画にコンビニと店がある。一軒家の種類がすべて出て、同じ種類が続かない。家・店・アパート・自販機の正面が道を向く。重ならない。背景は使う数のインスタンスだけを描き、一軒家は種類ごとに分かれる |
| NFR-STAGE-01 | unit | 生成時間 |
