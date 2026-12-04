---
id: 012-snow
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
updated: 2026-12-04
---

# 012 雪の表現 — 設計

## 概要
すべて描画側（`src/render/`）で行い、sim は変えない。
- 積もった雪は、既存のマテリアルのシェーダーに処理を足す（`onBeforeCompile`）。
- 雪の地面（道路、道の外、近くの路面）は、柔らかい陰影の `MeshLambertMaterial` に処理を足す。
- 近くの路面（ハイトマップのソリの跡を含む）と雪煙は、それぞれメッシュ1つ（ドローコール1）。頂点を使い回し、毎フレームの生成はしない。

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-SNOW-01 | `render/snow/snowCover.ts`（`snowAmount`、`hasSnowCover`、`applySnowCover`）、`ModelFactory` の `decorate` |
| REQ-SNOW-07 | `render/snow/palette.ts`（純粋）、`render/snow/snowSurface.ts`、`render/snow/snowCover.ts` |
| REQ-SNOW-02 | `render/snow/snowSurface.ts`（`applySnowSurface`）、`CourseGround` |
| REQ-SNOW-05 | `render/snow/bank.ts`（`bankHeight`、`bankJitter`、`bankOffsets`、純粋）、`CourseGround` の `buildBankedGround` |
| REQ-SNOW-03 | `render/snow/snowField.ts`（`SnowField`、純粋）、`render/snow/NearSnow.ts` |
| REQ-SNOW-06 | `render/snow/NearSnow.ts`、`render/snow/snowSurface.ts`（`near`） |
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
  光の計算のあと、雪の量に `snow.coverRamp` を掛けた割合で、色をパレットの色（REQ-SNOW-07。`tone = coverTone + (1 − lit) × shadeRange` を帯にしたもの）に置き換える。
- 調整値は uniform をすべてのマテリアルで共有し、lil-gui で変えるとすぐ反映される。

## 路面の質感（REQ-SNOW-02）
- 道路と地面には、新しい `MeshLambertMaterial` に `applySnowSurface(material, kind)` で処理を足したものを使う（`kind`：`road` 圧雪、`field` 新雪、`near` 近くの路面）。トゥーンの段を使わず、陰影を滑らかにする（参考画像のふかふかの雪）。
- 帯のジオメトリの uv（u：0〜1 で横、v：道に沿った距離 m）を使う。
- 色は REQ-SNOW-07 の「雪の配色と質感」で決める。道路（圧雪）は `snow.roadTone`、道の外（新雪）は `snow.fieldTone` を基本の位置にし、値ノイズ2段で ±`snow.roadMottle` だけずらす（道の外はその半分）
- 最初から付いている跡（車のわだち）は描かない。道に残る跡はソリの跡（ハイトマップ）だけ
- 道の外は道路より明るくし、境目を分かるようにする
- 凹凸の陰影：シェーダーで高さ `h(x, s)`（m）を求め、その傾きで法線を傾ける（`normal_fragment_maps` の直後）。遠くの道路と道の外はジオメトリが平らなので陰影だけ、近くの路面は実際にも同じ高さに動かす（REQ-SNOW-06）
  - 道路：圧雪のでこぼこ（値ノイズ2段、高さ ±0.75 × `snow.lumpHeight` m）
  - 道の外：ゆるい吹きだまりのうねり（でこぼこの 1.5 倍の高さ、長い波長）
  - ノイズは5次の補間の値ノイズで、段ごとに向きを回す（陰影に格子のマス目が出ないように）。ハッシュは三角関数を使わない軽いもの
  - 傾き：`h` を 3cm ずらして2回差を取る。道に沿った座標の向きは、画面上の微分（`dFdx`、`dFdy`）から求める
  - 遠くのちらつきを防ぐため、でこぼこはカメラから `snow.bumpRange` m で消す

## 雪の配色と質感（REQ-SNOW-07。ADR 0005）
- パレット：`snow.palette`（5色。0%、25%、50%、75%、100% の位置）。補間は sRGB の値のまま直線で行い（CSS のグラデーションと同じ）、最後に線形に直して出す。uniform には変換しない sRGB の値を入れる
- パレット上の位置 `tone`（0 が明るいクリーム、1 が紺）：
  ```
  lit    = clamp(dot(法線, 太陽) / dot(上, 太陽), 0, 1)       // 平らな面で 1、太陽に背くほど 0
  cavity = smoothstep(0, snow.cavityDepth, −ハイトマップの値)   // 凹みの奥（近くの路面だけ）
  tone   = 基本の位置 + ムラ + (1 − lit) × snow.shadeRange + cavity × snow.cavityTone
  ```
- トゥーン（明るさの帯）：`q = tone / snow.band` の整数部ごとに段にし、段の境目（小数部 0.5）を幅 `snow.bandSoft` でなだらかにつなぐ。`snow.bandStrength` で元の `tone` と混ぜる（`bandTone`）
- 帯の境目の線：小数部が 0.5 の所に、画面上の幅 1.5px の淡い線（パレットの 0% の色）を `snow.contourLine` の強さで引く。画面上で帯が細かくなる遠くでは消す（`fwidth` で判断）
- 写実的な質感（近くだけ）
  - 雪の粒：ワールド座標の細かい値ノイズ（約 5cm）で法線を少し傾ける。強さ `snow.grain`、カメラから `snow.grainRange` m で消す
    - 帯と線は粒を足す前の法線の `lit` で決め、粒による明暗の差 `(lit − 粒を足した lit) × shadeRange` は帯にしたあとに連続した値として足す（粒で帯の境目がうねらないように）
  - きらめき：ワールド座標の 6cm 角のマスごとに、乱数で傾けた小さな面の向きを決め、太陽と視線の中間の向き（ハーフベクトル）に近い面だけを光らせる（鋭いハイライト）。見る向きが変わると瞬く。明るさ `snow.sparkle`、カメラから `snow.sparkleRange` m で消す
  - 照り返し：斜めから見るほど（フレネル、5乗）、パレットの 50% の色（空の色）に `snow.sheen` だけ寄せる
- 出力：光の計算の結果は使わず、パレットの色をそのまま出す（トーンマッピングなし。フォグは掛かる）
- 純粋な関数（`render/snow/palette.ts`）：`paletteAt(t, palette)`、`bandTone(t, band, soft, strength)`、`snowTone(base, lit, cavity, t)`。シェーダーと同じ式で、単体テストで確かめる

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

## 近くの路面の形（REQ-SNOW-06）
- `NearSnow`：ソリの `snow.nearBack` m 後ろから `snow.nearAhead` m 前までの道路を覆う、細かい格子のメッシュ1つ（横 `snow.nearColStep` m、縦 `snow.nearRowStep` m ごとの頂点。約 71 × 228 = 1.6 万頂点）
  - 行は道に沿った距離 `k × nearRowStep` に揃える（ソリが動いても頂点が雪の模様の上を滑らない）
  - 頂点の属性は（横位置 m、行の番号）だけで、変わらない。行ごとの中心の位置、向き、勾配を小さな浮動小数のテクスチャ（行の数 × 2）に入れ、毎フレーム書き換える。頂点シェーダーがそれを読んで位置と法線を作る
  - 頂点シェーダーで、路面と同じ高さ `h` だけ上下に動かす。前方の端の `snow.nearFade` m、後ろの端の 0.6m、道の端の 0.45m では動きを 0 に戻す（遠くの平らな道路と土手につながる）
  - ソリの真下（横 1.0m、前後 1.6m のなだらかな範囲）は、でこぼこを平らにならす（ソリの影が埋もれないように）
  - 陰影の向き（横と前）は、行の向きと勾配から頂点シェーダーで求めて渡す。形を動かした三角形から画面上の微分で求めると、三角形ごとに陰影が段になるため
- 遠くの道路は、近くの路面の範囲（`uNearFrom`〜`uNearTo`）を描かない（`discard`）。凹んだ所が平らな道路に隠れないようにするため
- 視錐台での省略はしない（`frustumCulled = false`）

## ソリの跡：動的なハイトマップ（REQ-SNOW-03）
- `SnowField`（純粋。three に依存しない）：道に沿った座標の、雪の高さの変化（m）の地図
  - 横 `snow.fieldCols` マス（道幅いっぱい）、縦 `snow.fieldRows` マス（1マス `snow.fieldCellS` m）の `Float32Array`。0 が手つかずの雪、負が押し固めた所、正が押しのけた雪
  - 縦は道に沿った距離で輪のように使う（行 = floor(s / fieldCellS) mod fieldRows）。ソリが進んだら、前の新しい行を 0 に戻してから使う。今の行から fieldRows − 4 行より後ろは「古い」として描かない（後ろの端の 1m で薄くする）
  - 距離が戻ったら（新しいプレイ）全部 0 に戻す
- 書き込み（地面にいる間、毎フレーム）：前のフレームから今までにソリの後ろ（中心の `snow.stampOffset` m）が通った行ごとに、横位置を補間して押す（1フレームで 10m より飛んだら、つながず今の行だけ押す）
  - ソリの底：中心から幅 ±`snow.hullWidth` m を深さ `snow.hullDepth` m まで押し固める（なだらかな縁）
  - 滑走部：±`snow.runnerOffset` m に、深さ `snow.grooveDepth` m、幅 `snow.grooveWidth` m のガウス形まで押し固める
  - 押し固め：目標の高さより高いマスだけを目標まで下げ、下げた分（体積）を左右に分けて数える
  - 押しのけ：下げた体積の `snow.pushRatio` を、溝の外側 1.7 × 幅の所にガウス形で積む。マスごとに乱数で 0.6〜1.4 倍にする（押しのけた雪の塊）。押しのけの体積の和は、下げた体積 × pushRatio に等しい
  - 横に速く動いたときも、行ごとの横位置で押すので、滑走部が通った幅だけ削れる
- 崩れ：毎フレーム、書き込んでいる行の近く（後ろ 3m）の、押しのけて積もった雪（正の分）だけを横方向にならす（`p += k × (左 + 右 − 2p)`、k = min(`snow.slump` × dt, 0.25)。体積は変わらない）。縁が時間とともになだらかになる。押し固めた溝（負の分）は崩れない
- 着地：空中から地面に戻ったフレームに、ソリの位置に楕円の凹み（深さ `snow.landDepth` m、横 0.6m、前後 1.0m）を押し、同じように押しのける
- 描画：`SnowField` を半精度の浮動小数のテクスチャ（R16F、線形補間、縦は繰り返し）にして、近くの路面の頂点とフラグメントで読む。毎フレーム、書き換えた行だけを変換して送る
  - 高さ `h` = でこぼこ × (1 − 押し固めの割合) × ソリの真下のならし ＋ ハイトマップの値。押し固めの割合 = clamp(−値 / 0.03, 0, 1)（固めた所は滑らか）
  - 陰影の傾きは、ハイトマップを1マスずらして読んだ差も足す
- 色の帯の跡のメッシュ（旧 `SledTrail`）と、点の記録（旧 `TrailPoints`、`sampleTrail`）は使わない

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
| `snow.snowColor` | 0xf4eae2 | 色 | 積もった雪の色（光の計算の前） |
| `snow.palette` | [0xf4eae2, 0xecc8b8, 0xc0b7be, 0x7989a7, 0x3e5079] | 色×5 | 雪のパレット（Fuji morning） |
| `snow.roadTone` | 0.05 | 0..1 | 道路（圧雪）の基本の位置 |
| `snow.fieldTone` | 0.02 | 0..1 | 道の外（新雪）の基本の位置 |
| `snow.coverTone` | 0.02 | 0..1 | 上向きの面の雪の基本の位置 |
| `snow.coverRamp` | 0.9 | 0..1 | 上向きの面の雪をパレットの色に置き換える割合 |
| `snow.shadeRange` | 0.5 | 0..1 | 太陽に背いたときにパレット上で進む量 |
| `snow.cavityTone` | 0.22 | 0..1 | 凹みの奥でパレット上で進む量 |
| `snow.cavityDepth` | 0.08 | m | 凹みの奥とみなす深さ |
| `snow.band` | 0.055 | 0..1 | 明るさの帯の幅（5.5%） |
| `snow.bandSoft` | 0.3 | 0..1 | 帯の境目のなだらかさ |
| `snow.bandStrength` | 0.75 | 0..1 | 帯にする強さ |
| `snow.contourLine` | 0.35 | 0..1 | 帯の境目の線の強さ |
| `snow.grain` | 0.35 | 傾き | 雪の粒の凹凸の強さ |
| `snow.grainRange` | 10 | m | 雪の粒を出す距離 |
| `snow.sheen` | 0.25 | 0..1 | 斜めから見たときの照り返し |
| `snow.roadMottle` | 0.05 | 明るさ | 道路のムラの強さ |
| `snow.sparkle` | 1.2 | 明るさ | きらめきの明るさ |
| `snow.sparkleRange` | 22 | m | きらめきを出す距離 |
| `snow.lumpHeight` | 0.03 | m | 圧雪のでこぼこの高さ |
| `snow.bumpRange` | 30 | m | でこぼこの陰影を出す距離 |
| `snow.nearBack` | 8 | m | 近くの路面のソリより後ろの長さ |
| `snow.nearAhead` | 26 | m | 近くの路面のソリより前の長さ |
| `snow.nearRowStep` | 0.15 | m | 近くの路面の縦の頂点の間隔（変えたら作り直し） |
| `snow.nearColStep` | 0.1 | m | 近くの路面の横の頂点の間隔（変えたら作り直し） |
| `snow.nearFade` | 6 | m | 近くの路面の前の端で凹凸を平らに戻す長さ |
| `snow.grooveDepth` | 0.09 | m | ソリの溝の深さ |
| `snow.grooveWidth` | 0.13 | m | ソリの溝の幅 |
| `snow.hullDepth` | 0.025 | m | ソリの底で押す深さ |
| `snow.hullWidth` | 0.35 | m | ソリの底で押す幅（中心から片側） |
| `snow.pushRatio` | 0.85 | 割合 | 押し固めた体積のうち、縁に積む割合 |
| `snow.slump` | 2 | 1/秒 | 縁が崩れてならされる速さ |
| `snow.landDepth` | 0.1 | m | 着地の凹みの深さ |
| `snow.stampOffset` | -0.5 | m | 雪を押す位置（ソリの中心から前後） |
| `snow.fieldCols` | 96 | マス | ハイトマップの横のマス数（変えたら作り直し） |
| `snow.fieldRows` | 128 | マス | ハイトマップの縦のマス数（変えたら作り直し） |
| `snow.fieldCellS` | 0.08 | m | ハイトマップの縦の1マス（変えたら作り直し） |
| `snow.bankHeight` | 0.4 | m | 土手の頂上の高さ |
| `snow.bankCrest` | 0.35 | m | 道の端から土手の頂上までの距離 |
| `snow.bankWidth` | 1.5 | m | 道の端から、土手が道の外の高さに下がるまでの距離 |
| `snow.fieldHeight` | 0.12 | m | 道の外の雪の高さ（道路より高い分） |
| `snow.bankJitter` | 0.35 | 割合 | 土手の高さの不揃い（±） |
| `snow.runnerOffset` | 0.3 | m | 滑走部の位置（ソリの中心から） |
| `snow.carveMinRatio` | 0.25 | 横の最高速度に対する割合 | 雪煙が出始める横の速さ |
| `snow.carveMaxRate` | 260 | 粒/秒 | 雪煙の最大の量 |

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-SNOW-01 | unit | `snowAmount` が上向きほど多く、横・下向きは 0。`hasSnowCover` の対象。`ModelFactory` の decorate が対象にだけ効き、ソリのマテリアルは変わらない |
| REQ-SNOW-07 | unit / e2e / manual | `paletteAt`（端と中間の色）、`bandTone`（強さ 0 で元のまま、1 で段になる）、`snowTone`（太陽に背くほど・凹むほど大きい、0..1 に収まる）。見た目は実機 |
| REQ-SNOW-02 | e2e / manual | 既存の E2E（シェーダーのエラーが出ない）。見た目は実機 |
| REQ-SNOW-05 | unit | `bankHeight`：道の端で 0、頂上で最大、遠くで fieldHeight。`bankJitter` が範囲内で決まった値。`buildBankedGround`：道幅の内側に頂点がない、道の端の頂点の高さが道路と同じ |
| REQ-SNOW-03 | unit | `SnowField`：押した所が凹む、押しのけで体積が保たれ両側に積もる、崩れで縁がなだらかになり体積が保たれる、空中では変わらない、着地の凹み、前の行の消去、距離が戻ったら消える |
| REQ-SNOW-06 | e2e / manual | 既存の E2E（シェーダーのエラーが出ない）。見た目と継ぎ目は実機 |
| REQ-SNOW-04 | unit | `carveRate`：空中と遅いときは 0、横の速さに対して単調、最高速度で 1 |
| NFR-SNOW-01 | e2e / manual | 既存の E2E。デバッグ表示のドローコール、実機の FPS |
