---
id: 012-snow
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
updated: 2026-12-04
---

# 012 雪の表現 — 設計

## 概要
すべて描画側（`src/render/`）で行い、sim は変えない。
- 積もった雪と路面は、既存のマテリアルのシェーダーに処理を足す（`onBeforeCompile`）。新しいメッシュは増やさない。
- 跡と雪煙は、それぞれメッシュ1つ（ドローコール1）。頂点を使い回し、毎フレームの生成はしない。

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-SNOW-01 | `render/snow/snowCover.ts`（`snowAmount`、`hasSnowCover`、`applySnowCover`）、`ModelFactory` の `decorate` |
| REQ-SNOW-02 | `render/snow/snowSurface.ts`（`applySnowSurface`）、`CourseGround` |
| REQ-SNOW-05 | `render/snow/bank.ts`（`bankHeight`、`bankJitter`、`bankOffsets`、純粋）、`CourseGround` の `buildBankedGround` |
| REQ-SNOW-03 | `render/snow/trail.ts`（`TrailPoints`、純粋）、`render/snow/SledTrail.ts` |
| REQ-SNOW-04 | `render/fx/intensity.ts` の `carveRate`、`render/fx/CarveSpray.ts` |
| NFR-SNOW-01 | 上記の作り方。マテリアルは起動時のタイトル画面の描画でコンパイルされる |

## 上向きの面の雪（REQ-SNOW-01）
- 対象：アセットの分類が `env`（道路、路面標示、道の外の地面、電線を除く）と `obs`。`player`、`pickup`、`gimmick` は対象外（`hasSnowCover(id)`）。
- `ModelFactory` に、マテリアルを差し替える口 `decorate?: (id, material) => Material` を足す（001 の拡張）。
  対象のアセットには、元のマテリアルを **複製** して雪の処理を足したものを使う。仮アセットのマテリアルは色ごとに共有されているので、複製しないとソリなど対象外のものまで白くなるため。複製は元のマテリアルごとに1つだけ作る。
- シェーダー：法線と「上」（ビュー空間に直した (0,1,0)）の内積 `up` から雪の量を求め、拡散色を雪の色に寄せる。
  ```
  amount = cover × smoothstep(edge0 − 0.12 × n, edge1, up)   // n はワールド座標の値ノイズ（雪の縁を不揃いにする）
  diffuseColor.rgb = mix(diffuseColor.rgb, snowColor, amount)
  ```
  `normal_fragment_maps` の直後に入れる（光の計算の前。トゥーンの陰影はそのまま効く）。インスタンスの色合い（家の色違い）には雪の色は染まらない。
- 調整値は uniform をすべてのマテリアルで共有し、lil-gui で変えるとすぐ反映される。

## 路面の質感（REQ-SNOW-02）
- `CourseGround` の道路と地面のマテリアルを複製し、`applySnowSurface(material, kind)` で処理を足す（`kind`：`road` 圧雪、`field` 新雪）。
- 帯のジオメトリの uv（u：0〜1 で横、v：道に沿った距離 m）を使う。
- 道路（圧雪）
  - 色：`snow.roadColor` を基本に、値ノイズ2段で ±`snow.roadMottle` の明るさのムラ
  - わだち：道の中心から ±`snow.rutOffset` m の2本。幅 `snow.rutWidth` m で、道に沿ってゆるく揺らす。`snow.rutDarken` だけ暗く、少し青くする
- 道の外（新雪）：`snow.fieldColor` を基本に、ムラは弱め
- きらめき（両方）：0.15m 角のマス目ごとに乱数を引き、まれなマスだけ光らせる。カメラの位置で乱数を変えて瞬かせる。カメラから `snow.sparkleRange` m より遠いものは消す（遠くでのちらつき防止）。光は照明のあとに足す（`opaque_fragment` の前）
- 道の外は道路より明るくし、境目を分かるようにする
- 凹凸の陰影：ジオメトリは平らのまま、シェーダーで高さ `h(x, s)`（m）を求め、その傾きで法線を傾ける（`normal_fragment_maps` の直後。トゥーンの陰影と半球光がそのまま効く）
  - 道路：わだちの溝（深さ `snow.rutDepth` m、わだちの中心で最も深い）と、溝の両側の盛り上がり（深さの 0.45 倍）、圧雪のでこぼこ（値ノイズ2段、高さ `snow.lumpHeight` m）
  - 道の外：ゆるい吹きだまりのうねり（でこぼこの 1.5 倍の高さ、長い波長）
  - 傾き：`h` を 3cm ずらして2回差を取る。道に沿った座標の向きは、画面上の微分（`dFdx`、`dFdy`）から求める
  - トゥーンの陰影は3段なので、小さな傾きは段に埋もれて見えない。そこで、傾けた法線と元の法線の太陽の向きとの内積の差 `relief` を求め、光の計算のあとの色に `1 + snow.relief × relief` を掛けて、滑らかな明暗を足す
  - 遠くのちらつきを防ぐため、でこぼこはカメラから `snow.bumpRange` m、わだちは その2倍で消す
  - わだちの暗さ（`snow.rutDarken`）は、溝の深さの割合で付ける

## 雪の厚み（REQ-SNOW-05）
- 道の外の地面を、平らな帯から「断面を持つ帯」に変える（`buildBankedGround`。メッシュは1つのまま）。道幅の内側には地面を作らない（道路と重ならない）
- 断面：道の端からの距離 `d`（m）と、場所ごとの倍率 `j` で高さを決める（`bankHeight(d, j, t)`）
  ```
  c = snow.bankCrest、W = snow.bankWidth、H = snow.bankHeight × j、F = snow.fieldHeight
  d ≤ c：H × (1 − (1 − d/c)²)            // 道の端（高さ 0）から急に立ち上がる。雪の層の厚みが見える面
  c < d < W：F + (H − F) × (1 − smoothstep(c, W, d))   // 頂上からなだらかに下がる
  d ≥ W：F
  ```
- 頂点を置く距離（`bankOffsets`）：0、0.35c、0.7c、c、c＋0.45(W−c)、W、地面の端（左右で14列。三角形の増加を抑える）
- 不揃い：`bankJitter(s, side, snow.bankJitter)` = 1 ± bankJitter。道に沿った距離 s の1次元の値ノイズ2段で、左右で別の値にする（同じコースなら毎回同じ形）
- 地面の行の間隔は今と同じ `course.roadStep`。法線は頂点から求める（`computeVertexNormals`）
- 調整値を変えたら、地面だけを作り直す（`GameView.applyTuning`）
- 道の脇の電柱、自販機、塀などは高さ 0 のまま置く（根元が雪に埋まって見える）

## ソリの跡（REQ-SNOW-03）
- `TrailPoints`（純粋）：道に沿った座標 (s, x) の点を記録する
  - `update(s, x, grounded)`：地面にいて、前の点から `snow.trailSpacing` m 以上進んだら点を足す。空中のときは「途切れ」の印を付け、次の点から新しい線にする
  - `snow.trailLength` m より後ろの点は捨てる（リングバッファ、最大 `ceil(長さ / 間隔) + 2` 点）
  - `clear()`：新しいプレイで消す
- `SledTrail`：Mesh 1つ。2本の滑走部（ソリの中心から ±`snow.runnerOffset` m）それぞれに、幅 `snow.trailWidth` m の帯を描く
  - 最新の点の先に、今のソリの位置をつなげ、滑走部から跡が出ているように見せる
  - 頂点の色の透明度で、後ろへ行くほど薄くする（`snow.trailOpacity` → 0）
  - 道路から 0.015m 浮かせ、`polygonOffset` でちらつきを防ぐ。半透明のパスで描く
  - 頂点とインデックスは最大数で先に確保し、`drawRange` で描く数を変える

## 曲がるときの雪煙（REQ-SNOW-04）
- `carveRate(vx, maxLateralSpeed, airborne, minRatio)`（純粋）：`airborne` なら 0。`r = |vx| / maxLateralSpeed` として `smoothstep(minRatio, 1, r)`（0..1）
- `CarveSpray`：Points 1つ（最大 240 粒、通常の合成、白に近い青）。1秒に `carveRate × snow.carveMaxRate` 粒を、曲がる外側（`−sign(vx)`）の滑走部の後ろから出す
  - 速さ：外側へ 1.5〜5 m/s、上へ 2〜5 m/s、前へはソリの 0.55〜0.8 倍（後ろへ流れて見える）。寿命 0.5 秒、重力あり、地面で消える
- 既存の雪しぶき（006 の `SnowSpray`）はそのまま

## 調整値（tuning の `snow` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `snow.cover` | 0.95 | 0..1 | 上向きの面の雪の濃さ |
| `snow.coverEdge0` | 0.45 | 内積 | これより上向きでない面には積もらない |
| `snow.coverEdge1` | 0.75 | 内積 | これより上向きの面は雪の濃さいっぱい |
| `snow.snowColor` | 0xf7f9fd | 色 | 積もった雪の色 |
| `snow.roadColor` | 0xdde3ec | 色 | 圧雪の道路の色 |
| `snow.fieldColor` | 0xf6f8fc | 色 | 道の外の新雪の色 |
| `snow.roadMottle` | 0.05 | 明るさ | 道路のムラの強さ |
| `snow.rutOffset` | 0.8 | m | わだちの位置（道の中心から） |
| `snow.rutWidth` | 0.45 | m | わだちの幅 |
| `snow.rutDarken` | 0.09 | 明るさ | わだちの暗さ |
| `snow.sparkle` | 0.6 | 明るさ | きらめきの明るさ |
| `snow.sparkleRange` | 22 | m | きらめきを出す距離 |
| `snow.rutDepth` | 0.06 | m | わだちの溝の深さ（陰影の強さ） |
| `snow.lumpHeight` | 0.03 | m | 圧雪のでこぼこの高さ |
| `snow.bumpRange` | 30 | m | でこぼこの陰影を出す距離（わだちはその2倍） |
| `snow.relief` | 1.5 | 倍 | 凹凸に足す滑らかな明暗の強さ |
| `snow.bankHeight` | 0.4 | m | 土手の頂上の高さ |
| `snow.bankCrest` | 0.35 | m | 道の端から土手の頂上までの距離 |
| `snow.bankWidth` | 1.5 | m | 道の端から、土手が道の外の高さに下がるまでの距離 |
| `snow.fieldHeight` | 0.12 | m | 道の外の雪の高さ（道路より高い分） |
| `snow.bankJitter` | 0.35 | 割合 | 土手の高さの不揃い（±） |
| `snow.trailSpacing` | 0.4 | m | 跡の点の間隔 |
| `snow.trailLength` | 24 | m | 跡の長さ |
| `snow.trailWidth` | 0.12 | m | 跡1本の幅 |
| `snow.runnerOffset` | 0.3 | m | 滑走部の位置（ソリの中心から） |
| `snow.trailOpacity` | 0.45 | 0..1 | 跡のいちばん濃いところ |
| `snow.carveMinRatio` | 0.25 | 横の最高速度に対する割合 | 雪煙が出始める横の速さ |
| `snow.carveMaxRate` | 260 | 粒/秒 | 雪煙の最大の量 |

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-SNOW-01 | unit | `snowAmount` が上向きほど多く、横・下向きは 0。`hasSnowCover` の対象。`ModelFactory` の decorate が対象にだけ効き、ソリのマテリアルは変わらない |
| REQ-SNOW-02 | e2e / manual | 既存の E2E（シェーダーのエラーが出ない）。見た目は実機 |
| REQ-SNOW-05 | unit | `bankHeight`：道の端で 0、頂上で最大、遠くで fieldHeight。`bankJitter` が範囲内で決まった値。`buildBankedGround`：道幅の内側に頂点がない、道の端の頂点の高さが道路と同じ |
| REQ-SNOW-03 | unit | `TrailPoints`：間隔、長さの上限、空中での途切れ、clear |
| REQ-SNOW-04 | unit | `carveRate`：空中と遅いときは 0、横の速さに対して単調、最高速度で 1 |
| NFR-SNOW-01 | e2e / manual | 既存の E2E。デバッグ表示のドローコール、実機の FPS |
