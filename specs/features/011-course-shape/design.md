---
id: 011-course-shape
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
owner:
updated: 2026-12-05
---

# 011 コースの起伏とカーブ — 設計

## 概要
sim はこれまでどおり **道に沿った座標**（距離 `s` = distance、道の中心からの横位置 `x`、地面からの高さ `y`）で計算する。カーブは sim に一切入れない（REQ-COURSE-04）。
坂は、sim が `gradeAt(s)`（勾配）だけを読み、速さを変える（REQ-COURSE-03）。
描画は、道に沿った座標をワールド座標に変換する `CoursePath` を通して、道路・地面・背景・配置物・ソリ・カメラを置く（REQ-COURSE-05〜07）。

```
sim（道に沿った座標）          render（ワールド座標）
 s, x, y ──────────────▶ CoursePath.toWorld(s, x, y) = 中心線(s) + x·右向き(s) + (高さ(s) + y)·上
 gradeAt(s) → 速さ              heading(s) → 物の向き、pitch(s) → ソリの前後の傾き
```

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-COURSE-01 | `sim/stage/course.ts` の `parseCourse`（`parseStageDef` から呼ぶ） |
| REQ-COURSE-02 | `course.ts` の `smoothstep` による向き・高さの変化 |
| REQ-COURSE-03 | `GameSim.step` の坂の処理、`course.ts` の `cruiseFactor` |
| REQ-COURSE-04 | sim が `heading` を使わないこと。`generateStage` と当たり判定は道に沿った座標のまま |
| REQ-COURSE-05 | `CoursePath`、`render/game/CourseGround.ts`、`Scenery`、`EntityView`、`SledView` |
| REQ-COURSE-06 | `FollowCamera`（cameraRig の結果を `CoursePath` で変換する） |
| REQ-COURSE-07 | `SledView`（`pitch = atan(勾配)`） |
| REQ-COURSE-08 | `stage1.json` の `course` |
| REQ-COURSE-09 | `course.ts` の `curvatureAt`、`GameSim` の `checkHop`・`stepAir` |
| REQ-COURSE-10 | `course.ts` の `turnRateAt`・`bankAt`、`RoadReliefSampler`（横の傾きに足す）、`CourseGround`（`roll`）、`SledView`（`tilt`）、`FollowCamera`（`bank`）、`Scenery`（道の端の地面に合わせる） |
| NFR-COURSE-01 | `CoursePath` の事前計算と線形補間、道路・地面のメッシュ各1つ |

## データ構造
ステージ定義（004）に、任意の `course` を加える。
```jsonc
"course": {
  "curves": [{ "from": 200, "to": 380, "turn": 25 }],   // turn：曲がる角度（度）。正なら右
  "slopes": [{ "from": 300, "to": 450, "rise": -10 }],   // rise：上る高さ（m）。負なら下り
  "lifts": [{ "from": 2390, "to": 2590, "height": 7, "approach": 70 }],  // 陸橋（height > 0）・立体交差（< 0）。省略可
  "forks": [{ "from": 1780, "to": 2300, "median": 12, "approach": 120 }]  // 道の分岐と合流。median：分離帯の幅（m）。省略可
}
```
- `curves` どうし、`slopes` どうしは重ならないこと（カーブと坂は重なってよい：曲がりながら下る坂）。
- 区間は 0 以上、ステージの長さ以下。`from < to`。
- 上限：最大勾配 `1.5 × |rise| / (to − from) ≤ course.maxGrade`、最小半径 `(to − from) / (1.5 × |turn(rad)|) ≥ course.minRadius`。

```ts
export interface CurveDef { from: number; to: number; turn: number }   // turn は度
export interface SlopeDef { from: number; to: number; rise: number }
export interface LiftDef { from: number; to: number; height: number; approach: number }
export interface ForkDef { from: number; to: number; median: number; approach: number }
export interface CourseDef { curves: CurveDef[]; slopes: SlopeDef[]; lifts?: LiftDef[]; forks?: ForkDef[] }   // StageDef.course（省略時は空）
```

## なめらかな形（REQ-COURSE-02）
区間内の進み具合 `u = clamp((s − from) / (to − from), 0, 1)` に、`S(u) = 3u² − 2u³`（smoothstep）を掛ける。
```
heading(s) = Σ turn_i[rad] × S(u_i)                      // 道の向き。0 で −Z 方向、正で右へ曲がる
height(s)  = Σ rise_i × S(u_i)
gradeAt(s) = Σ rise_i × 6u_i(1 − u_i) / (to_i − from_i)   // height の傾き。区間の両端で 0
```
向き・高さ・勾配・曲がり具合がすべて連続になり、折れ目ができない。

## 坂と速さ（REQ-COURSE-03）
```
f = clamp(1 − gradeAt(s) × slopeCruiseGain, minCruiseFactor, maxCruiseFactor)
巡航速度 = 区間の cruiseSpeed × f（× ブースト倍率）
速度    += −slopeAccel × gradeAt(s) × dt        // 坂を下る・上る直接の加減速
上りでは、002 の minSpeed（それより遅ければその速度）を下回らない
```
- 例：勾配 −10% の下りで、巡航速度は 1.25 倍。平らに戻ると、002 の加速カーブで元の巡航速度へ戻る。
- 配置の生成（004 REQ-STAGE-04）の「列の間に横へ動ける距離」は、坂で速くなった巡航速度 `cruiseSpeed × cruiseFactor(s)` で計算する（下り坂でも抜け道に届くように）。

## 坂の頂上で浮く（REQ-COURSE-09。2026-12-04 追加）
- 地面の曲がり具合 `curvatureAt(s)` = 高さの2階微分 = `Σ rise_i × (6 − 12u_i) / (to_i − from_i)²`。負なら上に凸（頂上）。
- 地面にいるとき、毎ステップ `lift = −speed² × curvatureAt(s) − feel.gravity` を求め、`lift ≥ course.hopMinAccel` なら浮く（`airborne = true`、`hop = true`、`vy = 0`）。イベント `hop` を出す。境目でちらつかないよう、重力をはっきり超えたときだけにする。
- 空中の縦の動き（ジャンプ台も同じ）：`y` は地面からの高さ。`vy += (−gravity − speed² × curvatureAt(s)) × dt`。頂上を越えて地面が下がっていく分だけ、地面から離れる。谷では早めに着地する。
- 頂上で浮いたときは、フリックするまで回らない（ジャンプ台は今までどおり自動で回る）。フリックせずに着地したら `land` だけを出し、トリックの得点は入れない。フリックしたら、ジャンプ台と同じくトリックになる。
- 浮いている間は空中として扱う（低い障害物を越えられる、ジャンプ台とブースト板には触れない）。
- 例：長さ 60m・高さ 5m の上りと下りの組（頂上の曲がり具合 約 −0.0083）では、時速約 200km（55m/s）より速いと浮く。

## カーブのバンク（REQ-COURSE-10。2026-12-04 追加）
- 曲がる速さ `turnRateAt(s)` = 向きの傾き（rad/m） = `Σ turn_i[rad] × 6u_i(1 − u_i) / (to_i − from_i)`。カーブの入口と出口で 0。
- バンクの角度 `clamp(course.bankGain × turnRateAt(s), ±course.maxBank)`。横の傾き `bankAt(s) = −tan(角度)`（m/m。横位置 x の高さに `bankAt(s) × x` を足す）。右カーブでは右（内側）が下がる。
- sim は使わない（ソリの動き、衝突、配置は変えない。REQ-COURSE-04）。描画で、道路の雪の起伏（012 REQ-SNOW-09）の横の傾きに足す：
  - 道路のメッシュ：`roadRelief(s, x) + bankAt(s) × x`
  - 近くの路面・ソリ・配置物・雪しぶき：`RoadReliefSampler` に `bankAt` を渡し、`tilt(s)` に足す（行の間は直線でつなぐ。道路のメッシュと同じ）
  - 道の外の地面・横道の路面：道の端の値（バンクを含む）を、道の端から `bankWidth` かけて 0 に戻す（`roadEdgeRelief`）。家並みは動かさない
  - 道の端の背景（電柱、塀、自販機、カーブミラー）：その横位置の地面の起伏（`edgeGroundShift`）だけ上下させる
  - ソリ：路面の横の傾きの角度だけ横に傾ける（影も）
  - カメラ：バンクの角度 × `course.cameraBankRatio` だけ傾ける（道路が少し水平に近く見え、傾いた道を走る感じを出す）
- 例：35 度・200m のカーブの真ん中で、曲がる速さ 約 0.0046 rad/m、バンク 約 7.9 度（道幅 7m で端の高さの差 約 1m）。

## 陸橋と立体交差（REQ-COURSE-11。2026-12-04 追加）
- 定義 `lifts`：区間 [from, to] で、走る道を周りの地面より `height`（m）持ち上げる（負なら掘り下げる）。前後 `approach`（m）で smoothstep の坂にする。
  - 検証：`0 ≤ from < to ≤ 長さ`、`0 < approach`、`2 × approach < to − from`、`height ≠ 0`、前後の坂の最大勾配 `1.5 × |height| / approach ≤ maxGrade`、lifts どうしは重ならず順に並ぶ。坂（slopes）とは重なってよい。
- `liftAt(s)` = `Σ height × (smooth(入口の進み) − smooth(出口の進み))`。`heightAt`・`gradeAt`・`curvatureAt` に含める（ソリの坂の加減速、頂上で浮くこと、配置の生成の届く距離にそのまま効く）。周りの地面の高さは `heightAt − liftAt`。
- 描画（`CourseGround`）：
  - 地面：道の端から `bankWidth`（土手）より外の列を `−liftAt(s)` 下げる。土手の外の端のすぐ外（+0.05m）に列を足し、段差を垂直にする。
  - 擁壁と欄干：道の端から `bankWidth` の所に、走る道と周りの地面の低い方の 0.3m 下から、高い方の 1.0m 上まで立てる（持ち上げが 0.25m 未満の所は作らない）。コンクリートの色の両面のマテリアル。
  - 横切る道：区間の真ん中（`(from + to) / 2`）で、幅 5m の道（`env.road`）を、周りの地面の高さで擁壁の外から左右に延ばす。そこの地面の雪は横道と同じく下げる（`crossCut`）。
  - 陸橋（height > 0）：擁壁の外の面の横切る道の所に、くぐり口（暗い面。高さ最大 4m）を貼る。
  - 立体交差（height < 0）：横切る道の所に、周りの地面の高さで走る道をまたぐ橋（長さ = 道幅 + 土手 + 両側 5m、幅 7m、厚さ 0.9m）と、両側の欄干（高さ 1.0m）を架ける。
  - 区間（前後 10m を含む）のタイルには横道（004 REQ-STAGE-09）を作らない（`blockStreetsIn`）。
- 描画（`Scenery`）：土手より外の背景は周りの地面の高さ（`edgeGroundShift` が `−liftAt` を返す）に置く。横切る道の中心から ±5.5m の背景は置かない。
- 調整値は加えない（形はステージ定義で決める。構造物の寸法は CourseGround の定数）。

## 道の分岐と合流（REQ-COURSE-12。2026-12-04 追加）
- 定義 `forks`：区間 [from, to] で道を2本に分ける。前後 `approach`（m）で広げる・寄せる。`median` は分かれきったときの分離帯の幅（m）。
  - 検証：`0 ≤ from < to ≤ 長さ`、`2 × approach < to − from`、`median > 0`、広がる速さ `1.5 × (道幅の半分 + median / 2) / approach ≤ course.maxForkDrift`、forks どうしは重ならず順に並ぶ、lifts と重ならない。
- 道の広がり `forkSpreadAt(s, laneHalf)` = `(laneHalf + median / 2) × (smooth(入口の進み) − smooth(出口の進み))`（laneHalf = `sled.roadHalfWidth`）。
  - 左右の道の中心：`±spread`。道の外の端の半分の幅 `W(s) = laneHalf + spread`。分離帯の半分の幅 `m(s) = spread − laneHalf`（0 以下なら分離帯はなく、1本の広い道）。
- ソリ（sim。002 REQ-SLED-07）：
  - いる側 `side`（x ≥ 0 なら右）。横の範囲：分離帯の端 `inner = m + ソリの半幅` が 0 より大きければ、右は `[inner, W − 半幅]`、左は `[−(W − 半幅), −inner]`。それ以外は `[−(W − 半幅), W − 半幅]`。目標横位置と横位置をこの範囲に収める（超過分は溜めない）。
  - 道と一緒に動く：1ステップで広がりが `Δspread` 変わったら、横位置と目標横位置に `side × Δspread` を足す（道に対する位置を保つ）。
  - 真ん中にいたソリは、分離帯の先端（inner が 0 を超える所）で範囲の端に置かれ、近い側の道へ押し出される。道の端と同じく、分離帯の端への押し込みも、こすれる（scrape。006 REQ-FEEL-13）。
- 配置の生成（004 REQ-STAGE-04）：
  - 広げる・寄せる区間（`[from, from + approach]`、`[to − approach, to]`）には列を置かない。
  - 分かれきった区間では、列ごとに左右の道それぞれで、ふつうの列と同じ方法（隙間、障害物、取得物、ギミック）で置く。横位置は道の中心からの位置で計算し、`±spread` を足す。隙間の位置は道ごとに持ち、分かれきった所では道の中心から始める。
  - 左右で並びを変える：分岐ごとに乱数で片方を「ごほうびの道」にし、コインの確率 +0.3、障害物の確率 +0.15。もう片方は障害物の確率 −0.15。
  - `StageRow` に `center`（道の中心）と `lane`（−1 / 1、ふつうの列は 0）を加える。
- 描画：
  - 道路：行ごとの幅を `W(s)` にする（`buildStripGeometry` の幅を関数で渡す）。道の外の地面・土手は `W(s)` から外へ置き、`roadEdgeRelief` も `W(s)` の所の値を使う。区間のタイルには横道を作らない。
  - 分離帯（`buildMedian`）：`m(s) > 0` の所に、高さ 0.25m の縁石（陸橋の擁壁と同じコンクリートの色）と、真ん中を 0.35m 盛った雪の上面（道の外の雪のマテリアル）を作る。先端は m が 0 に向かって細くなる。
  - 背景（`Scenery`）：道の両側の配置は横位置に `sign(x) × spread` を足して外へずらす。分離帯の上には、両端に沿って生け垣（m > 1.5m の所）、真ん中に木（m > 2.5m の所、12m おき）を置く（専用のインスタンス）。
  - 近くの路面とソリの跡（012）：ソリのいる側の道に合わせて `side × spread` だけ横にずらす。雪の模様は道に沿った座標（全体の横位置）のまま、ソリの跡は道ごとの横位置（`x − side × spread`）で描き込む。遠くの道路は、近くの路面が覆う所（横位置が `side × spread ± 道幅の半分`）だけ描かない。シェーダーは近くの分岐（`uFork`：from、to、approach、広がりの最大）と `uNearSide` から広がりを計算する。
  - カメラ：横位置の追従は、道の広がりで動いた分を除いて計算し（`clamp(x, −spread, spread)` を引いた値に followRatio を掛ける）、その分を足す。分離帯の上にカメラが寄らないようにする。

## CoursePath（sim/stage/course.ts。three に依存しない）
- `new CoursePath(course, from, to, step)`：`[from, to]` を `step`（1m）ごとに、中心線の位置（x, z）、向き、高さを事前に計算する。位置は向きを中点で積分する：`x += sin θ·ds`、`z −= cos θ·ds`。
- `sample(s)`：前後の点を線形補間する。範囲外は端の向きでまっすぐ伸ばす。
- `toWorld(s, x, y, out)`：`中心線(s) + x·(cos θ, 0, sin θ) + (height(s) + y)·(0, 1, 0)`。
- 物の向き：`rotationY = −θ`。ソリの前後の傾き：`pitch = atan(gradeAt(s))`。
- 範囲：ステージの `−100m` から `長さ + 300m`（スタートの後ろとゴールの先も描くため）。

## 描画
| 対象 | 方法 |
|---|---|
| 道路・地面（`CourseGround`） | 中心線に沿った帯状のメッシュを、道路（幅 = 道幅）と地面（片側 `groundHalfWidth`）で1つずつ作る。`roadStep`（2m）ごとに頂点を置く。マテリアルは仮アセット（`env.road`、`env.snow-ground`）のものを使う |
| 背景（`Scenery`） | 各配置を、その距離 `s_p` と横位置で `toWorld` に通し、`rotationY − θ(s_p)` に向ける。長さ可変のもの（塀・生け垣・電線）は `scenerySplit`（10m）以下に分けて置き（カーブでも道にはみ出さない）、坂の勾配に合わせて前後に傾ける（つなぎ目に段差を作らない）。家などは傾けない |
| 配置物（`EntityView`） | 位置を `toWorld(d, x, 浮かせる高さ)`、向きを `−θ(d)` にする。跳ね飛ばしは、道に沿った座標で計算してから変換する |
| ソリ（`SledView`） | 位置を `toWorld(s, x, y)`。向きは `−θ(s)` + 002 の傾き + 006 の回転、前後の傾きは `pitch`。影は地面（y = 0）に置く |
| 雪しぶき | 出す位置をワールド座標で求め、後ろ向き（道の向きの反対）に飛ばす。粒ごとに出したときの地面の高さを覚え、それより下で消す |
| カメラ（`FollowCamera`） | cameraRig（003）は道に沿った座標のまま計算し、位置と注視点を `toWorld` で変換する（高さはその地点の地面からの高さとして扱う）。注視点は道の 12m 先なので、カーブや坂の先を向く |
- カーブは緩やか（最小半径 100m 以上）なので、背景のタイルの考え方（004）はそのまま使える。
- フォグの範囲（120m）より遠くは描かないので、地面の帯の外側は空の色に溶ける。

## 実装時の補足（2026-12-04）
- `parseStageDef(raw, limits = tuning.course)`：course の検証の上限は tuning から読む。`StageDef.course` は省略時 `FLAT_COURSE`。
- `CoursePath` は s = 0 の中心線が原点になるよう、0 から前後へ積分する。範囲外は端の区間をそのまま伸ばす。
- 坂の直接の加減速は `stepSled` のあとに掛ける。上りでは「minSpeed と、加減速の前の速度の小さい方」を下回らない。
- 配置の生成は、前の列から今の列までの間で、坂による巡航速度の倍率の最大値（1m 刻みで調べる）を使う（`maxCruiseFactor`）。
- テスト用ステージ（`?stage=test`）にも、小さなカーブ（−25 度）と下り坂を入れ、E2E の通しプレイでコースの描画も通るようにした。2026-12-05 にステージを 150m に短くしたので（007 design）、カーブは 25〜105m、下り坂は 45〜135m で −6m にした。
- 長さ可変の背景は、glTF の部品の長さに近い区間に分ける（004 design の補足）。区間は `scenerySplit` 以下なので、カーブではみ出さない条件は変わらない。
- 道路と地面のメッシュは、ステージの `−100m` から `長さ + 300m` まで、ステージごとに1回作る（リトライでは作り直さない）。

## 調整値（tuning の `course` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `course.slopeAccel` | 8 | m/s²（勾配 1 あたり） | 坂を下る・上る直接の加減速。勾配 10% で 0.8 m/s² |
| `course.slopeCruiseGain` | 2.5 | 倍（勾配 1 あたり） | 勾配による巡航速度の変化。勾配 −10% で +25% |
| `course.minCruiseFactor` / `course.maxCruiseFactor` | 0.75 / 1.35 | 倍 | 坂による巡航速度の倍率の範囲 |
| `course.maxGrade` | 0.16 | 割合 | ステージ定義で許す最大勾配（16%。大きな坂のため 0.12 から変更） |
| `course.minRadius` | 100 | m | ステージ定義で許すカーブの最小半径 |
| `course.pathStep` | 1 | m | 中心線を事前計算する間隔 |
| `course.roadStep` | 2 | m | 道路・地面のメッシュの頂点の間隔 |
| `course.groundHalfWidth` | 80 | m | 地面の帯の片側の幅 |
| `course.scenerySplit` | 10 | m | 長さ可変の背景を分ける長さの上限 |
| `course.hopMinAccel` | 3 | m/s² | 坂の頂上で浮くのに要る、遠心力が重力を超える分（REQ-COURSE-09） |
| `course.bankGain` | 30 | m（rad ÷ rad/m） | バンクの角度 = bankGain × 曲がる速さ（REQ-COURSE-10） |
| `course.maxBank` | 0.17 | rad | バンクの角度の上限（約 10 度） |
| `course.cameraBankRatio` | 0.6 | 倍 | カメラをバンクに合わせて傾ける割合 |
| `course.maxForkDrift` | 0.14 | m/m | 道の分岐で、道が横へ広がる速さの上限（REQ-COURSE-12） |

## 最初のステージ（stage1.json の course）
- カーブ：左右交互に 8 か所（20〜35 度、長さ 150〜200m）。
- 坂：下り 5 か所（高さ 10〜20m、勾配 最大 10〜12%）、上り 2 か所（8〜9m）。終盤ほど長い下り坂にして、クライマックスで最高速に近づける。
- クリアタイムを試走で確かめ、基準タイム（parTime）とランクのしきい値を合わせ直す。
- 2026-12-04 改訂（ADR 0007。長さ 7100m）：
  - カーブ：左右交互に 20 か所（15〜35 度、長さ 100〜200m）。
  - 坂：大きな下り 7 か所（高さ 18〜32m、勾配 最大 13〜16%）、上り 6 か所（9〜14m）、ほかに短いうねり（長さ 60m・高さ 4〜5m の上りと下りの組）を 9 か所（2つ続く所もある）。速いと、うねりの頂上で浮く（REQ-COURSE-09）。クライマックス（4900m〜）の下りは高さを 18〜24m に抑え、最高速が上がりすぎないようにした。
  - 試走（隙間をたどる自動操作）：122.2 秒（最高 397km/h、浮いた回数 5）。操作なし：208.5 秒。改訂前のステージは同じ自動操作で 55.5 秒。基準タイムを 130 秒、ランクのしきい値を S 76000、A 46000、B 27000 にした（自動操作の得点 63900 との比を、改訂前と同じにした）。
- 2026-12-04 陸橋と立体交差を追加（REQ-COURSE-11）：陸橋 2390〜2590m（高さ 7m、前後 70m）、立体交差 4110〜4290m（深さ 7m、前後 70m）、陸橋 5260〜5390m（高さ 5m、前後 50m）。坂やうねりの間の平らな所に置いた。試走：自動操作 116.7 秒（最高 390km/h、浮いた回数 14）、操作なし 204.4 秒。基準タイムとランクのしきい値は変えない。
- 2026-12-04 道の分岐と合流を追加（REQ-COURSE-12）：1780〜2300m（分離帯 12m、前後 120m）、5480〜6100m（分離帯 14m、前後 120m）。陸橋・立体交差とは重ならない。試走：分岐で道を選ぶ自動操作 124.3 秒（衝突 0、得点 67275）、操作なし 203.7 秒。配置の乱数の並びが変わり、自動操作の最高速は 331km/h になった。基準タイムとランクのしきい値は変えない。
- 2026-12-05 改訂（ADR 0009。長さ 4970m）：7100m のコースを 0.7 倍に相似に縮めた。
  - カーブ・坂・分岐の位置と長さ、坂の高さを 0.7 倍（10m 単位に丸める）。坂の勾配とカーブの角度は変えない（カーブの半径は 0.7 倍になり、少しきつくなる）。大きな下りは高さ 12.6〜22.4m、うねりは長さ 40〜50m・高さ 3.5m。
  - 陸橋・立体交差は、高さ・前後の長さ・全体の長さを変えず、縮めた位置の近くの平らな所に置き直した：陸橋 1640〜1820m（高さ 7m、前後 70m。全体を 200m から 180m に）、立体交差 2870〜3030m（深さ 7m、前後 70m。全体を 180m から 160m に。直後のうねり 4 つを 30m 後ろへずらした）、陸橋 3670〜3780m（高さ 5m、前後 50m。全体を 130m から 110m に）。前後の坂は、高さ 7m では 70m より短くすると最大勾配 16% を超える。
  - 分岐：1250〜1610m、3840〜4270m（分離帯と前後 120m はそのまま）。
  - 試走（隙間をたどる自動操作）：93.7 秒（最高 319km/h、浮いた回数 11、衝突 0、得点 40375）。操作なし：152.1 秒。縮める前の同じ自動操作は 132.1 秒・得点 56325（現在の sim で測り直した値）。基準タイムとランクのしきい値は、自動操作の結果との比を縮める前と同じにした：基準タイム 130 → 92 秒、S 76000 → 54000、A 46000 → 33000、B 27000 → 19000。
- 試走の結果（2026-12-04、改訂前）：隙間をたどる自動操作で 51.8 秒（最高 358 km/h、ブーストと下り坂が重なったとき）、操作なしで 85.8 秒。坂を入れる前は 57.3 秒と 89.7 秒。基準タイムを 62 秒から 58 秒に、B のしきい値を 8000 から 9000 に変えた。

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-COURSE-01 | unit | course を読める。省略時は平らな直線。重なり、範囲外、勾配・半径の上限超えはエラー |
| REQ-COURSE-02 | unit | 向き・高さ・勾配が、区間の境目の前後で連続している |
| REQ-COURSE-03 | unit | 下り坂で巡航速度を超える／上り坂で減速し minSpeed を下回らない／平らに戻ると巡航速度へ戻る／決定的 |
| REQ-COURSE-04 | unit | カーブの有無で、同じ入力に対するソリの状態・衝突・配置が同じ |
| REQ-COURSE-05 | unit | toWorld の横方向が中心線に垂直で、距離が横位置と等しい。分けた背景の長さが上限以内 |
| REQ-COURSE-06 | unit | カメラがソリの後方（コースに沿って）にあり、注視点がカーブの先にある |
| REQ-COURSE-07 | unit | 下り坂でソリが前に傾く（pitch が負） |
| REQ-COURSE-08 | unit | stage1 にカーブと上り・下りの坂があり、大きな坂（高さ 14m 以上）が 3 つ以上、短いうねりが 4 組以上ある。試走（クリアタイム）は手で測って design に記録する |
| REQ-COURSE-12 | unit | forks の読み込みと検証、広がりの連続性、ソリの範囲（いる側の道）・道と一緒に動くこと・先端で押し出すこと・分離帯でこすれること・決定性、左右の道の列と隙間、道路の幅・分離帯・カメラの追従 |
| REQ-COURSE-11 | unit | lifts の読み込みと検証、持ち上げの連続性（勾配・曲がり具合が数値微分と一致、最大勾配以内）、土手の外の地面と背景の高さ、擁壁・くぐり口・橋、区間の横道を作らないこと、stage1 に陸橋と立体交差がある |
| NFR-COURSE-01 | unit | `sample` の計算時間 |

## 却下した案
| 案 | 却下した理由 |
|---|---|
| sim をワールド座標で計算し、カーブで横に押す | オーナーが「カーブは見た目だけ」を選んだ。sim を変えると当たり判定・生成・テストの作り直しが大きい |
| ベジェ曲線や制御点でコースを描く | JSON で調整しにくい。「どこからどこまで、何度曲がる・何 m 下る」の区間の方が直感的 |
| 坂を描画だけにする | オーナーが「下りで加速・上りで減速」を選んだ |
