---
id: 012-snow
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
updated: 2026-12-05
---

# 012 雪の表現 — 設計

## 概要
すべて描画側（`src/render/`）で行い、sim は変えない。
- 積もった雪は、既存のマテリアルのシェーダーに処理を足す（`onBeforeCompile`）。
- 雪の地面（道路、道の外、近くの路面）は、`MeshLambertMaterial` に処理を足し、光の計算は自前のもの（REQ-SNOW-07）に置き換える。
- 描画全体の色と光（トーンマッピング、露出、太陽）は `render/scene/look.ts` で決める（REQ-SNOW-08。ADR 0006）。
- 雪のシェーダーは GLSL ES 1.00 の範囲で書く（`texelFetch`、`textureSize`、ループを使わない。画面上の微分 `dFdx` は WebGL1 でも `OES_standard_derivatives` で使える）。
- 近くの路面（ハイトマップのソリの跡を含む）と雪煙は、それぞれメッシュ1つ（ドローコール1）。頂点を使い回し、毎フレームの生成はしない。

## 対応する要件
| REQ | 対応箇所 |
|---|---|
| REQ-SNOW-01 | `render/snow/snowCover.ts`（`snowAmount`、`hasSnowCover`、`applySnowCover`）、`ModelFactory` の `decorate` |
| REQ-SNOW-07 | `render/snow/snowShading.ts`（純粋な式と GLSL）、`render/snow/snowSurface.ts`、`render/snow/snowCover.ts` |
| REQ-SNOW-08 | `render/scene/look.ts`（`applyLook`、`sunDirection`）、`GameView` の光、`render/fx/screenFxShader.ts`（後処理のトーンマッピング） |
| REQ-SNOW-02 | `render/snow/snowSurface.ts`（`applySnowSurface`）、`CourseGround` |
| REQ-SNOW-05 | `render/snow/bank.ts`（`bankHeight`、`bankJitter`、`bankOffsets`、純粋）、`CourseGround` の `buildBankedGround` |
| REQ-SNOW-03 | `render/snow/snowField.ts`（`SnowField`、純粋）、`render/snow/NearSnow.ts` |
| REQ-SNOW-06 | `render/snow/NearSnow.ts`、`render/snow/snowSurface.ts`（`near`） |
| REQ-SNOW-09 | `render/snow/relief.ts`（`roadRelief`、`fieldRelief`、純粋）、`CourseGround`、`NearSnow`、`GameView`（ソリと雪煙）、`EntityView` |
| REQ-SNOW-04 | `render/fx/intensity.ts` の `carveRate`、`render/fx/CarveSpray.ts`、006 の `SnowSpray`（接地位置の雪しぶき） |
| NFR-SNOW-01 | 上記の作り方。マテリアルは起動時のタイトル画面の描画でコンパイルされる |
| REQ-SNOW-10 | `render/scene/sky.ts`（`SkyDome`、`DistantMountains`、`buildMountainRing`（純粋））、`GameView` のフォグの色 |
| REQ-SNOW-11 | `GameView` の光の色（`light` の色）、`render/game/sunShadow.ts`（`sunShadow`、純粋）、`SledView` の影 |
| REQ-SNOW-12 | `render/fx/DiamondDust.ts`（`wrapInBox`（純粋）と GLSL） |
| REQ-SNOW-13 | `render/fx/LightLeak.ts`（`sunFacing`（純粋）と画面全体の板） |
| NFR-SNOW-02 | 空・雪山・細氷・光のにじみはそれぞれメッシュ1つ。頂点は起動時に作り、毎フレームは uniform と位置だけ変える |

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
  雪の色 `snow.snowColor` は日向の雪の色（ソフトアイボリー。REQ-SNOW-07）。白飛びはトーンマッピング（REQ-SNOW-08）で抑える。
- 調整値は uniform をすべてのマテリアルで共有し、lil-gui で変えるとすぐ反映される。
- 足元の接地 AO と壁のムラ（Antigravity の PR #2 を取り込み）：雪を混ぜる前の色に掛ける。影の計算（シャドウマップ）は使わない
  ```
  y          = 物の座標での高さ（頂点シェーダーの transformed.y。原点は底面の中心なので足元からの高さ。assets.md）
  groundAo   = mix(snow.groundAo, 1, smoothstep(0, snow.groundAoHeight, max(y, 0)))     // groundShade(y, t)
  wallGrime  = 1 − snow.wallGrime + snow.wallGrime × n(ワールド xz × 0.65 + 高さ × 0.45)  // 壁の微かなムラ
  dampEdge   = 雪の縁（amount が 0.05〜0.35 で上がり、0.35〜0.85 で下がる山）
  base       = 元の色 × mix(shadowColor × 0.85 + 0.15, 白, groundAo) × wallGrime × (1 − snow.dampEdge × dampEdge)
  diffuseColor.rgb = mix(base, snowColor, amount)
  ```
  glTF のアセットで、メッシュが子として持ち上げてあるものは、そのメッシュの座標での高さになる（足元の陰が出ないことがある）

## 路面の質感（REQ-SNOW-02）
- 道路と地面には、新しい `MeshLambertMaterial` に `applySnowSurface(material, kind)` で処理を足したものを使う（`kind`：`road` 圧雪、`field` 新雪、`near` 近くの路面）。トゥーンの段を使わず、陰影を滑らかにする（参考画像のふかふかの雪）。
- 帯のジオメトリの uv（u：0〜1 で横、v：道に沿った距離 m）を使う。
- 色と陰影は REQ-SNOW-07 の「もふもふのシェーディング」で決める。道路はペールブルーの割合 `snow.roadPale`、道の外は `snow.fieldPale` を基本にし、値ノイズ2段で ±0.75 × `snow.roadMottle` だけずらす（道の外はその 0.55 倍）
- 最初から付いている跡（車のわだち）は描かない。道に残る跡はソリの跡（ハイトマップ）だけ（Antigravity の PR #1 が描いていた左右 2 本のわだちは、オーナーの選択で消した）
- 路肩（土手の根元）：道の中心からの横位置 |x| が、近くの路面の半幅 `uNearHalf` の手前 `snow.edgeShadeWidth` m から端までで、ペールブルーの割合を最大 `snow.edgeShade` 減らし、陰の強さ（簡易 AO の edgeShadow）を上げる。分岐では、近くの路面と同じく横にずらした位置で測る
- 道の外は道路より明るくし、境目を分かるようにする
- 凹凸の陰影：シェーダーで高さ `h(x, s)`（m）を求め、その傾きで法線を傾ける（`normal_fragment_maps` の直後）。遠くの道路と道の外はジオメトリが平らなので陰影だけ、近くの路面は実際にも同じ高さに動かす（REQ-SNOW-06）
  - 道路：斜めに流れる風紋（サストルギ）。向きを回した値ノイズ3段（長い波長の筋 0.55、中波長のうねり 0.32、細かい凹凸 0.18 の重み）で、高さはおよそ ±0.5 × `snow.lumpHeight` m。路肩では、端の手前 `snow.edgeLiftWidth` m から除雪の雪を最大 `snow.edgeLift` × `snow.lumpHeight` m 盛り上げる
  - 道の外：ゆるい吹きだまりのうねりと風紋（でこぼこの 1.55 倍の高さ、長い波長）
  - ノイズは5次の補間の値ノイズで、段ごとに向きを回す（陰影に格子のマス目が出ないように）。ハッシュは三角関数を使わない軽いもの
  - 傾き：`h` を 3cm ずらして2回差を取る。道に沿った座標の向きは、画面上の微分（`dFdx`、`dFdy`）から求める
  - 遠くのちらつきを防ぐため、でこぼこはカメラから 0.45 × `snow.bumpRange` m で弱め始め、1.15 × `snow.bumpRange` m で消す

## もふもふのシェーディング（REQ-SNOW-07。ADR 0006）
- `opaque_fragment` の前で、three の光の計算の結果を、次の自前の計算に置き換える（太陽は `directionalLights[0]`、空の光は `hemisphereLights[0]` の値を使う）。フォグとトーンマッピングはそのあとに three が掛ける
  ```
  N = 凹凸（と近くでは雪の粒）で傾けた法線、L = 太陽、V = 視線
  R = 押し固め（ハイトマップの R。近くの路面だけ。ほかは 0）
  wrapD  = clamp((dot(N, L) + wrap) / (1 + wrap), 0, 1)          // ラップディフューズ
  flatD  = 平らな面の wrapD（dot(上, L) で求める）
  albedo = mix(snowColor, snowPale, pale + ムラ)                  // pale：道路 roadPale、道の外 fieldPale
  G = 押し出された雪の盛り上がり（ハイトマップの G。近くの路面だけ）
  albedo = mix(albedo, packedColor, R × packedTint)               // 押し固めた所は暗く冷たい青
  albedo = mix(albedo, snowColor, G × pushedBright)               // 押し出した雪の縁は明るく
  shade  = mix(shadowColor, 白, smoothstep(shadeStart, 1, clamp(wrapD / flatD, 0, 1)))   // 太陽に背く面ほどアイスブルー
  boost  = 1 + sunBoost × clamp((wrapD − flatD) / max(1 − flatD, 0.18), 0, 1)            // 太陽に向いた斜面を少し明るく
  ao     = cavityAO(R, edgeShadow, t)                             // 溝と路肩の根元の簡易 AO
  col    = albedo × shade × mix(shadowColor, 白, ao) × (太陽の色 × wrapD × boost + 空の光の放射照度) / π
  col   += rimColor × rim × pow(1 − dot(N, V), rimPower) × (1 − R) × 光の明るさ × (1 + pushedRim × G)   // フレネルのリム光
  col   += 太陽の色 × iceSheen(dot(N, H), R) × sheen / π          // 押し固めた所の氷の光沢
  col   += きらめき（2 層）
  ```
  - `cavityAO(packed, edge, t)` = clamp(1 − aoPacked × packed − aoEdge × edge, aoMin, 1)
  - `iceSheen(nh, packed)` = packed × (0.16 × nh^14 + 0.34 × nh^64)（広い艶と鋭い艶）。H は太陽と視線の中間の向き
  - 光の明るさ = (太陽の色 × flatD + 空の光) / π の輝度（リム光が暗い所で浮かないように）
- 押し固めた所の凹凸：手続きのでこぼこ（`snow.lumpHeight`）と雪の粒は、(1 − R) 倍にする（ふっくらした凹凸を抑える）
- 雪の粒（近くだけ）：ワールド座標の細かい値ノイズ（約 5cm）の差で法線を少し傾ける。強さ `snow.grain`、カメラから `snow.grainRange` m で消す
- きらめき（2 層。どちらも押し固めた所では (1 − `snow.sparklePackedFade` × R) 倍に弱める）。ワールド座標のマスごとに、乱数で傾けた小さな面の向きを決め、太陽と視線の中間の向き（ハーフベクトル H）とのなす角が小さいときだけ光らせる（マスの中の1点だけ）。見る向きや太陽が変わると瞬く
  - 近くの鋭い粒：7.5cm 角のマス、`pow(dot(面, H), 180)`、明るさ 0.95 × `snow.sparkle` × 太陽の色。カメラから 0.55〜1 × `snow.sparkleRange` m で消す
  - 中距離の柔らかい光：19cm 角のマス、`pow(dot(面, H), 48)`、明るさ `snow.shimmer` × `snow.sparkle` × 太陽とリム光の色の間。カメラから 0.7〜`snow.shimmerRange` × `snow.sparkleRange` m で消す
- 色（初期値）：日向 `snow.snowColor` ソフトアイボリー、`snow.snowPale` ペールブルー、陰 `snow.shadowColor` アイスブルー、押し固め `snow.packedColor` スレートブルー、リム光 `snow.rimColor`
- 純粋な関数（`render/snow/snowShading.ts`）：`wrapDiffuse(nl, wrap)`、`rimLight(nv, power, strength, packed)`、`packedAmount(r, tint)`、`snowHeight(r, g, t)`、`iceSheen(nh, packed)`、`cavityAO(packed, edge, t)`。シェーダーと同じ式で、単体テストで確かめる

## 色と光（REQ-SNOW-08。ADR 0006）
- `applyLook(renderer, light)`：`toneMapping = CustomToneMapping`、`toneMappingExposure = light.exposure`、`outputColorSpace = SRGBColorSpace`。起動時と調整値を変えたときに呼ぶ
- 色の仕上げ（Antigravity の PR #2 の「平成デジカメ風」を、後処理のパスを足さずに作り直したもの）：three の `CustomToneMapping` の式を、`installGrade` で「ACES Filmic → `lookGrade`」に差し替える（`ShaderChunk.tonemapping_pars_fragment` の中の空の `CustomToneMapping` を置き換える。three の式が変わって置き換えられないときは、`ACESFilmicToneMapping` に戻す（仕上げだけ抜ける）。差し替えは単体テストで確かめる）。各物のシェーダーの最後のトーンマッピングで掛かるので、描画の回数も描画ターゲットも増えない（NFR-SNOW-02）
  ```
  d  = sqrt(ACES の結果)                                           // 表示の明るさ（ガンマ 2 の近似。pow より軽い）
  d += d × smoothstep(gradeGlowStart, 1.02, 輝度(d)) × gradeGlow × (1.03, 1, 0.96)   // 明るい所の暖かい肩（広がりはない）
  d  = mix(d, d²(3 − 2d), gradeContrast)                          // 黒を締める S 字（0 と 1 は動かない）
  d  = mix(輝度(d), d, gradeSaturation)                             // 彩度
  結果 = clamp(d, 0, 1)²                                            // 線形に戻す。このあと three が sRGB に直す
  ```
  - 値はシェーダーを作るときに埋め込む（three のトーンマッピングの式は、露出のほかに uniform を受け取れないため）。起動時に決める値で、lil-gui には出さない
  - TS の `gradeColor(rgb, t)` が同じ式（単体テスト用）
  - PR #2 にあった、明るい所の周りへのにじみの広がり、画面の端の色収差、暗部の粒状感は、画面を読み直す後処理が要るので入れない。太陽の側の光のにじみは `LightLeak`（REQ-SNOW-13）が受け持つ
- 画面効果の後処理（006 `ScreenFx`）は、シーンをいったん描画ターゲットに描く。three は描画ターゲットにはトーンマッピングを掛けないので、後処理のシェーダーがシーンを読むときに、three と同じ ACES Filmic の式（露出は uniform）と同じ色の仕上げ（`lookTone`。値は `gradeUniform` を共有）を掛けてから sRGB に直す
- ワイプ（007 REQ-FLOW-11）は画面へ直接描くので、同じトーンマッピングと色の仕上げが掛かる
- 太陽：`sunDirection(elevation, azimuth)` = (cos e × sin a, sin e, −cos e × cos a)。方位はワールドの −z（コースの始まりの進む向き）から +x の向きへの角度。初期値は高度 `light.sunElevation` = 22°、方位 `light.sunAzimuth` = 60°（右前方からの斜光。溝の壁に光と陰が付き、前方を見るとハーフベクトルが地面に近くきらめきが出る）
- 太陽の強さ `light.sunIntensity`、空の光（`HemisphereLight`）の強さ `light.hemiIntensity` で明るさを合わせる
- 雪以外の物（家、ソリなど）にも同じトーンマッピングと太陽が効く

## 晴れた雪山の朝（REQ-SNOW-10〜13。ADR 0008）
新しいシェーダーは、ほかのマテリアルと同じく `#include <tonemapping_fragment>` と `#include <colorspace_fragment>` を通す（画面と後処理のターゲットで同じに見える）。色は tuning の 16 進（sRGB）を `Color` に入れ、線形の値として渡す。

### 空（`SkyDome`）
- 半径 140m の球の内側（`BackSide`）。毎フレーム、カメラの位置に置く。`depthWrite: false`、`fog: false`、`renderOrder = -2`、視錐台の省略なし。
- 視線の向き d（単位ベクトル）、高さ h = d.y、太陽の向き L として：
  ```
  up    = smoothstep(0, 0.55, h)
  col   = mix(skyHorizon, skyZenith, up^0.8)
  s     = max(dot(d, L), 0)
  col   = mix(col, sunTint, s^3 · (1 − 0.7·up) · 0.65 · smoothstep(0, 0.08, h))   // 太陽の側の杏色（地平線ちょうどは霞の色のまま）
  col  += sunTint · s^24 · 0.6 · smoothstep(−0.02, 0.05, h)                       // 太陽のまわりのにじみ
  col  += sunColor · smoothstep(0.9993, 0.9997, s) · 6                            // 太陽の円
  col   = mix(skyHorizon, col, smoothstep(−0.03, 0.02, h))                        // 地平線より下は霞の色
  ```
- シーンの背景色とフォグの色は `light.skyHorizon` にする（遠くの物が地平線の霞に溶ける）。

### 遠くの雪山（`DistantMountains`、`buildMountainRing`）
- `buildMountainRing(seed)`（純粋）：2列の稜線（奥の列：半径 135m、高さ 12〜30m、前の列：半径 112m、高さ 6〜18m）。方位 0〜360° を 1 列 96 点に分け、高さは決まった擬似乱数の大きな山と小さな起伏の和（最初と最後の点が同じ高さで閉じる）。
  - 各点に、稜線（高さ H）、肩（半径 −0.08·R、高さ 0.35·H、位置を少しずらす）、裾（半径 −0.16·R、高さ −8m）の3段の頂点を置き、2段の三角形の帯にする。頂点は共有しない（面ごとの法線で、ローポリの面が太陽の当たり方で塗り分けられる）。
  - 属性：`position`、`normal`（面の法線）、`aLayer`（0 奥、1 前）、`aHeight`（裾 0〜稜線 1）。奥の列の三角形を先に並べる（前の列が上に描かれる）。
- 毎フレーム、カメラの位置に置く（無限に遠い物）。`depthWrite: false`、`renderOrder = -1`（空の次、ステージの物より先に描くので、ステージの物は常に手前に描かれる）。
- 色：
  ```
  lit  = max(dot(n, L), 0)
  sun  = mix(sunColor, sunTint, 0.35)                                       // 朝日の当たる斜面は杏色を帯びる
  c    = mountainSnow · (skyLight·0.6 + sun·lit^0.8·1.1)
  c   *= mix(0.8, 1.15, smoothstep(0.5, 1, aHeight))                          // 稜線に近いほど雪が白く明るい
  c    = mix(c · (0.62, 0.7, 0.82), c, smoothstep(0.2, 0.55, aHeight))        // 麓は林で暗く青い
  haze = max(aLayer == 奥 ? 0.3 : 0.12, 1 − smoothstep(0, 0.25, aHeight))
  c    = mix(c, skyHorizon, haze)                                        // 空気遠近。裾は霞の色に溶ける
  ```

### 朝の光の色（REQ-SNOW-11）
- 太陽（`DirectionalLight`）の色 `light.sunColor`（朝日の金色）、空の光（`HemisphereLight`）の空の色 `light.skyLight`（青）、地面の色 `light.groundLight`（雪の照り返しの淡い暖色）。
- ソリの影：`sunShadow(elevation, azimuth, height)`（純粋）は、太陽と逆向きの水平の単位ベクトル（ワールド）と、影の長さ `height / tan(elevation)`（最大 4m）を返す。高さは `light.shadowHeight`（ソリと乗り手の高さの目安）。
  - `SledView` の影は、中心から外へ薄くなる楕円（起動時に作る 64 × 64 のアルファのテクスチャ）。色は青みの黒（朝の陰、濃さ 0.38）。
  - 影は雪の凹凸（押し固めていない雪、ソリの溝）の上に見せるため、奥行きで隠さない（`depthTest: false`）。不透明の物の列で、地面などの後（`renderOrder = 1`）、ソリと乗り手の前（`renderOrder = 2`）に描き、合成は `CustomBlending`（SrcAlpha、OneMinusSrcAlpha）で行う。近くの障害物の上にも影が重なることがあるが、すぐ後ろへ流れるので許す。幅の半径 0.5m、長さの半径 0.55m + 長さ/2、中心を長さ/2 だけ影の向きへずらす。
  - 向きは、路面の傾き（勾配とバンク）の面の中で、ワールドの影の向きに合わせる（`rotation.set(pitch, −heading, bank)` の後に、面の中で `影の方位 + heading` だけ回す。ずらす量も面の中で回して足す）。高く跳ぶほど薄く小さくするのは今のまま。

### 細氷のきらめき（`DiamondDust`）
- `Points` 1つ、粒 `light.dustCount` 個。頂点の `position` には 0..1 の種を入れる（起動時に決まった擬似乱数で作る）。
- 粒の範囲は、カメラの前方 14m を中心にした箱（幅 24m、高さ 10m、奥行き 36m。ワールドの軸に沿う）。粒のワールド位置は `wrapInBox(種 · 箱 + ゆっくりした漂い, 中心, 箱)`：中心からのずれを箱の大きさで折り返す（`mod`）。粒はワールドに止まっているので、ソリが走ると後ろへ流れる。
- 大きさ：画面の縦の画素数と視野角から、1m が何画素かを求め（`uPxPerUnit`）、`light.dustSize` m の粒を、1.5〜8 画素（端末の画素比を掛ける）に収める。
- 明るさ：
  ```
  twinkle = max(sin(時間·(2〜5) + 種·40), 0)^24          // 粒ごとに時々光る
  sunward = 0.4 + 0.6 · max(dot(視線, L), 0)^2            // 太陽の側ほど光る
  a       = (0.18 + 1.6·twinkle·sunward) · 箱の端で薄く · カメラから 2〜5m で薄く
  ```
  光ったときは十字のきらめき（丸い点に細い十字を足す）にする。色は暖かい白。加算合成（乗算済みの色、覆う割合 0）。

### 光のにじみと周辺減光（`LightLeak`）
- 画面全体の板1枚（頂点シェーダーで画面の座標をそのまま出す）。`depthTest: false`、`depthWrite: false`、`renderOrder = 1000`、視錐台の省略なし。乗算済みの色の通常の合成（下の色 × (1 − a) + 色）。
- 毎フレーム、太陽の向きをカメラで画面の座標（NDC）へ写し、`sunFacing(カメラの前方と太陽の向きの内積)` を掛ける（太陽が真横より後ろなら 0、前ほど 1）。
  ```
  d     = (画面の位置 − 太陽の画面の位置) · (縦横比, 1)
  glow  = 0.6·exp(−0.9·|d|²) + 0.4·exp(−1.6·|d|)
  色    = sunTint · light.leak · sunFacing · glow
  a     = light.vignette · smoothstep(0.55, 1.45, |画面の位置 · (1, 0.8)|)
  ```

## 雪の厚み（REQ-SNOW-05）
- 道の外の地面を、平らな帯から「断面を持つ帯」に変える（`buildBankedGround`。メッシュは1つのまま）。道幅の内側には地面を作らない（道路と重ならない）
- 断面：道の端からの距離 `d`（m）と、場所ごとの倍率 `j` で高さを決める（`bankHeight(d, j, t)`）
  ```
  c = snow.bankCrest、W = snow.bankWidth、H = snow.bankHeight × j、F = snow.fieldHeight
  d ≤ c：H × (1 − (1 − d/c)²)            // 道の端（高さ 0）から急に立ち上がる。雪の層の厚みが見える面
  c < d < W：F + (H − F) × (1 − smoothstep(c, W, d))   // 頂上からなだらかに下がる
  d ≥ W：F
  ```
- 頂点を置く距離（`bankOffsets`）：0、0.35c、0.7c、c、c＋0.45(W−c)、W、W＋1.5、W＋4、W＋8、W＋14、W＋24、地面の端（地面の端より手前のものだけ。W より外は REQ-SNOW-09 の吹きだまりのため）
- 不揃い：`bankJitter(s, side, snow.bankJitter)` = 1 ± bankJitter。道に沿った距離 s の1次元の値ノイズ2段で、左右で別の値にする（同じコースなら毎回同じ形）
- 地面の行の間隔は今と同じ `course.roadStep`。法線は頂点から求める（`computeVertexNormals`）
- 調整値を変えたら、地面だけを作り直す（`GameView.applyTuning`）
- 道の脇の電柱、自販機、塀などは高さ 0 のまま置く（根元が雪に埋まって見える）

- 横道（004 REQ-STAGE-09）の所では、土手、道の外の高さ、吹きだまりに `(1 − streetCut(s, side))` を掛ける（004 design「交差点と横道」）。

## 雪の起伏（REQ-SNOW-09）
- 見た目だけの起伏。sim のコース（011 の勾配）とソリの高さは変えない。形はジオメトリに乗せる（陰影だけではない）
- 道路の雪 `roadRelief(s, x, t)`（m）：道に沿った距離 s の1次元の値ノイズ2段で、うねり `u(s)`（−1..1）と横の傾き `v(s)`（−1..1）を作る
  ```
  L = snow.reliefLength
  u(s) = 2 × (noise1(s / L) + 0.5 × noise1(s / (0.43 L) + 17.3)) / 1.5 − 1
  v(s) = 同じ形で、別の位置（+ 531.7）から
  roadRelief = snow.roadRelief × u(s) + snow.roadReliefTilt × v(s) × x     // 横の位置 x に対して直線
  ```
  - x に対して直線にするので、横に頂点が2列しかない遠くの道路の帯でも形が正確に出る
- 道の外の吹きだまり `fieldRelief(s, x, t)`（m）：2次元の値ノイズ2段 `n`（0..1）で `snow.fieldRelief × n × ramp`。`ramp = smoothstep(bankCrest, bankWidth + 2, d)`（d は道の端からの距離）。0 以上なので、道の外の雪は元の高さより下がらない
- 地面（`buildBankedGround`）の高さ = 土手の断面 ＋ 道の端の道路の起伏 × (1 − smoothstep(0, bankWidth, d)) ＋ 吹きだまり。道の端（d = 0）では道路の起伏と同じ高さ
  - 吹きだまりの形を出すため、頂点を置く距離に `bankWidth` の外側の 1.5、4、8、14、24m を足す（左右で 13 列ずつ。地面の端を含む）
- 遠くの道路（`buildStripGeometry`）：頂点の高さに `roadRelief` を足す
- 近くの路面：行ごとのテクスチャの y に `snow.roadRelief × u(s)` を足し、2段目の y に横の傾き `roadReliefTilt × v(s)` を入れる。頂点シェーダーで `y += 横位置 × 傾き`、法線と陰影の横の向きも傾きに合わせる（起伏は前後の端でも 0 に戻さない。遠くの道路と同じ形なので継ぎ目が出ない）
- 近くの路面、ソリ、障害物は、遠くの道路の行（`course.roadStep` ごと）の値を直線でつないだ起伏（`RoadReliefSampler`）を使う。遠くの道路のメッシュと高さがぴったり合う
- ソリ（体と影）、雪しぶき、曲がるときの雪煙、火花の出る位置、障害物と取得物（`EntityView`）は、描く高さに起伏を足す。ソリの前後の傾きには、起伏の前後 0.5m の差を足す（ソリの先が雪に刺さらないように）
- 調整値を変えたら、地面と道路を作り直す（`GameView.applyTuning`。障害物は次のプレイから）

## 近くの路面の形（REQ-SNOW-06）
- `NearSnow`：ソリの `snow.nearBack` m 後ろから `snow.nearAhead` m 前までの道路を覆う、細かい格子のメッシュ1つ（横 `snow.nearColStep` m、縦 `snow.nearRowStep` m ごとの頂点。約 71 × 228 = 1.6 万頂点）
  - 行は道に沿った距離 `k × nearRowStep` に揃える（ソリが動いても頂点が雪の模様の上を滑らない）
  - 頂点の属性は（横位置 m、行の番号）だけで、変わらない。行ごとの中心の位置、向き、勾配を小さな浮動小数のテクスチャ（行の数 × 2、最近傍）に入れ、毎フレーム書き換える。頂点シェーダーがそれを `texture2D`（行の中心の uv）で読んで位置と法線を作る（GLSL ES 1.00）
  - 頂点シェーダーで、路面の高さ `h`（REQ-SNOW-03 の式）だけ上下に動かす。前方の端の `snow.nearFade` m、後ろの端の 0.6m、道の端の 0.45m では動きを 0 に戻す（遠くの平らな道路と土手につながる）
  - ソリの真下（横 1.0m、前後 1.6m のなだらかな範囲）は、でこぼこを平らにならす（ソリの影が埋もれないように）
  - 陰影の向き（横と前）は、行の向きと勾配から頂点シェーダーで求めて渡す。形を動かした三角形から画面上の微分で求めると、三角形ごとに陰影が段になるため
- 遠くの道路は、近くの路面の範囲（`uNearFrom`〜`uNearTo`）を描かない（`discard`）。凹んだ所が平らな道路に隠れないようにするため
- 視錐台での省略はしない（`frustumCulled = false`）

## ソリの跡：動的圧雪（REQ-SNOW-03）
- `SnowField`（純粋。three に依存しない）：道に沿った座標の、R（沈み込み 0..1）と G（盛り上がり 0..1）の地図
  - 横 `snow.fieldCols` = 512 マス（道幅いっぱい。1マス約 1.4cm）、縦 `snow.fieldRows` = 2048 マス（1マス `snow.fieldCellS` = 0.06m、輪の長さ約 123m。プレイヤー後方 18m 〜 前方約 104m のライバル跡まで同時に収め、遠くの道路シェーダーでも同じテクスチャを読んでシームレスに描く）。中では `Float32Array` 2つで持つ
  - 縦は道に沿った距離で輪のように使う（行 = floor(s / fieldCellS) mod fieldRows）。ソリが進んだら、前の新しい行を 0 に戻してから使う。今の行から fieldRows − 4 行より後ろは「古い」として描かない（後ろの端の 1m で薄くする）
  - 距離が戻ったら（新しいプレイ）全部 0 に戻す
- 描き込み（地面にいる間、毎フレーム）：前のフレームから今までにソリの後ろ（中心の `snow.stampOffset` m）が通った行ごとに、横位置を補間して筆を置く（1フレームで 10m より飛んだら、つながず今の行だけ）
  - 筆を置く位置は、ソリの前の端（中心の `snow.stampOffset` m 前）。行はソリの前の端が通ったときに押されるので、ソリの下の雪はソリ全体で押し固められている
  - 底の筆：中心から ±`snow.hullWidth` m（ソリの幅）を `snow.hullPress` の R で押す。縁は幅 `snow.hullEdge` m でなだらかにする
  - 滑走部の筆：±`snow.runnerOffset` m を中心に、幅 `snow.grooveWidth` m のガウス形（中心で 1）。`b = max(底, 滑走部)`、`R = max(R, b)`
  - 外周の輪：ソリの幅の端からの距離 `e = |d| − hullWidth` について `ring = exp(−((e − rimRadius) / rimWidth)²)`（e > 0 の外側だけ）。`rimStrength` 倍する
  - 曲がるときの外側：横の滑り `slip = |Δx / Δs|`、`k = min(slip / snow.turnSlip, 1)`。外側（横に動く向きの反対側。CarveSpray と同じ）の輪を `1 + snow.turnRim × k` 倍にする
  - `G = max(G × (1 − b), ring × (1 − R))`（溝の中の盛り上がりは消し、押し固めた所には盛らない）。値は 0..1 に収める
- 着地：空中から地面に戻ったフレームに、ソリの位置に楕円（横 0.6m、前後 1.0m）の凹み `R = max(R, snow.landPress × (1 − smoothstep(0.6, 1, e)))` と、その周りの輪 `G`（e = 1.15 の所）を置く（e は楕円で正規化した距離）
- 回復（降雪。任意）：`snow.recover`（1/秒。0 なら何もしない）。行ごとに最後に回復を掛けた時刻を持ち、`R, G ×= exp(−recover × 経過時間)`。毎フレーム 16 行ずつ順に掛け、筆を置く行には置く前に掛ける（書き換えた行だけを送る）
- 描画：8bit の RGBA テクスチャ（512 × 512、R = 沈み込み、G = 盛り上がり。線形補間、縦は繰り返し。WebGL1 でも使える形式）。毎フレーム、書き換えた行だけを 0..255 に直し、行ごとの部分更新（`addUpdateRange`）で送る。作り直しや全部消したときは全体を送る
  - 高さ `h` = でこぼこ × (1 − R) × ソリの真下のならし − R × `snow.snowDepth` ＋ G × `snow.rimHeight`（`snowHeight`）
  - 陰影の法線：フラグメントでハイトマップを3回読み（その点、横に1マス、前に1マス）、差から高さの傾きを求めて法線を傾ける（有限差分）。手続きのでこぼこの傾きは 3cm の差で求めて足す
- ソリの沈み込み：ソリの中心の下の R × `snow.snowDepth` だけ、ソリ（体と影）を低く描く（`NearSnow.depthUnder`）。急に変わらないよう、1秒に 12 の速さで追う。sim の高さは変えない
- 旧方式（押し固めと押しのけの体積、崩れ）、色の帯の跡のメッシュ（旧 `SledTrail`）、点の記録（旧 `TrailPoints`、`sampleTrail`）は使わない

## 曲がるときの雪煙（REQ-SNOW-04）
- `carveRate(vx, maxLateralSpeed, airborne, minRatio)`（純粋）：`airborne` なら 0。`r = |vx| / maxLateralSpeed` として `smoothstep(minRatio, 1, r)`（0..1）
- `CarveSpray`：Points 1つ（最大 240 粒、通常の合成、白に近い青）。1秒に `carveRate × snow.carveMaxRate` 粒を、曲がる外側（`−sign(vx)`）の滑走部の後ろから出す
  - 速さ：外側へ 1.5〜5 m/s、上へ 2〜5 m/s、前へはソリの 0.55〜0.8 倍（後ろへ流れて見える）。寿命 0.5 秒、重力あり、地面で消える
- 移動中の接地位置の雪しぶきは、既存の 006 の `SnowSpray`（速さに応じてソリの後ろの地面から出す）をそのまま使う

## 調整値（tuning の `snow` セクション）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `snow.cover` | 0.95 | 0..1 | 上向きの面の雪の濃さ |
| `snow.coverEdge0` | 0.45 | 内積 | これより上向きでない面には積もらない |
| `snow.coverEdge1` | 0.75 | 内積 | これより上向きの面は雪の濃さいっぱい |
| `snow.snowColor` | 0xf6eee1 | 色 | 日向の雪の色（ソフトアイボリー）。上向きの面の雪にも使う |
| `snow.snowPale` | 0xe0e9f4 | 色 | 日向の雪のもう一方の色（ペールブルー） |
| `snow.shadowColor` | 0x9bb2d6 | 色 | 陰の色（アイスブルー） |
| `snow.packedColor` | 0x8ea2c2 | 色 | 押し固めた雪の色（スレートブルー） |
| `snow.rimColor` | 0xdce8ff | 色 | リム光の色 |
| `snow.roadPale` | 0.35 | 0..1 | 道路のペールブルーの割合 |
| `snow.fieldPale` | 0.08 | 0..1 | 道の外のペールブルーの割合 |
| `snow.roadMottle` | 0.2 | 割合 | 道路のムラの強さ（道の外はその半分） |
| `snow.wrap` | 0.45 | 0..1 | ラップディフューズの回り込み |
| `snow.rim` | 0.35 | 明るさ | リム光の強さ |
| `snow.rimPower` | 4 | 乗 | リム光の鋭さ |
| `snow.packedTint` | 0.5 | 0..1 | 押し固めた所を押し固めの色に寄せる割合 |
| `snow.grain` | 0.35 | 傾き | 雪の粒の凹凸の強さ |
| `snow.grainRange` | 10 | m | 雪の粒を出す距離 |
| `snow.sparkle` | 1.2 | 明るさ | きらめきの明るさ |
| `snow.sparkleRange` | 22 | m | きらめきを出す距離 |
| `snow.lumpHeight` | 0.03 | m | 圧雪のでこぼこの高さ |
| `snow.bumpRange` | 30 | m | でこぼこの陰影を出す距離 |
| `snow.nearBack` | 8 | m | 近くの路面のソリより後ろの長さ |
| `snow.nearAhead` | 26 | m | 近くの路面のソリより前の長さ |
| `snow.nearRowStep` | 0.15 | m | 近くの路面の縦の頂点の間隔（変えたら作り直し） |
| `snow.nearColStep` | 0.1 | m | 近くの路面の横の頂点の間隔（変えたら作り直し） |
| `snow.nearFade` | 6 | m | 近くの路面の前の端で凹凸を平らに戻す長さ |
| `snow.snowDepth` | 0.18 | m | R = 1 の沈み込みの深さ（雪の深さ） |
| `snow.rimHeight` | 0.06 | m | G = 1 の盛り上がりの高さ |
| `snow.grooveWidth` | 0.12 | m | 滑走部の筆の幅 |
| `snow.hullWidth` | 0.4 | m | ソリの底で押す幅（中心から片側。ソリの幅） |
| `snow.hullPress` | 0.8 | 0..1 | ソリの底で押す R |
| `snow.hullEdge` | 0.06 | m | ソリの底の筆の縁のなだらかさ |
| `snow.rimRadius` | 0.1 | m | ソリの幅の端から盛り上がりの頂上までの距離 |
| `snow.rimWidth` | 0.07 | m | 盛り上がりの輪の幅 |
| `snow.rimStrength` | 0.7 | 0..1 | 盛り上がりの強さ（G） |
| `snow.turnRim` | 1.0 | 倍 | 曲がる外側の盛り上がりを強める量 |
| `snow.turnSlip` | 0.4 | Δx/Δs | 外側の盛り上がりがいちばん強くなる横の滑り |
| `snow.landPress` | 0.7 | 0..1 | 着地の凹みの R |
| `snow.recover` | 0 | 1/秒 | 降雪で跡が浅くなる速さ（0 で回復しない） |
| `snow.stampOffset` | 0.5 | m | 筆を置く位置（ソリの中心から前。ソリの前の端。player.sled.glb の長さ 1.0m に合わせる） |
| `snow.fieldCols` | 512 | マス | 動的テクスチャの横のマス数（変えたら作り直し） |
| `snow.fieldRows` | 2048 | マス | 動的テクスチャの縦のマス数（変えたら作り直し） |
| `snow.fieldCellS` | 0.06 | m | 動的テクスチャの縦の1マス（変えたら作り直し） |
| `snow.bankHeight` | 0.4 | m | 土手の頂上の高さ |
| `snow.bankCrest` | 0.35 | m | 道の端から土手の頂上までの距離 |
| `snow.bankWidth` | 1.5 | m | 道の端から、土手が道の外の高さに下がるまでの距離 |
| `snow.fieldHeight` | 0.12 | m | 道の外の雪の高さ（道路より高い分） |
| `snow.bankJitter` | 0.35 | 割合 | 土手の高さの不揃い（±） |
| `snow.runnerOffset` | 0.25 | m | 滑走部の位置（ソリの中心から。player.sled.glb の滑走部に合わせる） |
| `snow.roadRelief` | 0.15 | m | 道路の雪のうねりの大きさ（±） |
| `snow.roadReliefTilt` | 0.02 | 傾き | 道路の雪の横の傾きの大きさ（±） |
| `snow.reliefLength` | 14 | m | 道路の雪のうねりの長さ |
| `snow.fieldRelief` | 0.4 | m | 道の外の吹きだまりの高さ（最大） |
| `snow.fieldReliefLength` | 9 | m | 道の外の吹きだまりの大きさ |
| `snow.carveMinRatio` | 0.25 | 横の最高速度に対する割合 | 雪煙が出始める横の速さ |
| `snow.carveMaxRate` | 260 | 粒/秒 | 雪煙の最大の量 |
| `snow.edgeLift` | 0.55 | 倍 | 路肩の除雪の雪の盛り上がり（`lumpHeight` に対する倍） |
| `snow.edgeLiftWidth` | 1.1 | m | 路肩の盛り上がりの幅（端から） |
| `snow.edgeShade` | 0.18 | 割合 | 路肩でペールブルーの割合を減らす量 |
| `snow.edgeShadeWidth` | 0.95 | m | 路肩の陰の幅（端から） |
| `snow.sheen` | 0.55 | 明るさ | 押し固めた所の氷の光沢 |
| `snow.pushedBright` | 0.55 | 割合 | 押し出した雪の縁を日向の色に寄せる最大 |
| `snow.pushedRim` | 0.45 | 倍 | 押し出した雪の縁のリム光の増し |
| `snow.sunBoost` | 0.16 | 割合 | 太陽に向いた斜面を明るくする量 |
| `snow.shadeStart` | 0.18 | 割合 | 陰（アイスブルー）が日向に変わり始める wrapD / flatD |
| `snow.aoPacked` | 0.24 | 割合 | 押し固めた溝の簡易 AO |
| `snow.aoEdge` | 0.14 | 割合 | 路肩の根元の簡易 AO |
| `snow.aoMin` | 0.65 | 倍 | 簡易 AO の下限 |
| `snow.sparklePackedFade` | 0.65 | 割合 | 押し固めた所できらめきを弱める割合 |
| `snow.shimmer` | 0.28 | 倍 | 中距離の柔らかいきらめきの明るさ（`sparkle` に対する倍） |
| `snow.shimmerRange` | 1.65 | 倍 | 中距離のきらめきが届く距離（`sparkleRange` に対する倍） |
| `snow.groundAo` | 0.72 | 倍 | 雪を載せる物の足元の明るさ（接地 AO） |
| `snow.groundAoHeight` | 0.95 | m | 接地 AO が消える高さ |
| `snow.wallGrime` | 0.07 | 割合 | 壁の微かなムラ |
| `snow.dampEdge` | 0.1 | 割合 | 雪の縁の湿り（わずかに暗く） |

## 調整値（tuning の `light` セクション。REQ-SNOW-08）
| キー | 初期値 | 単位 | 説明 |
|---|---|---|---|
| `light.exposure` | 0.88 | 倍 | トーンマッピングの露出 |
| `light.sunElevation` | 22 | 度 | 太陽の高度 |
| `light.sunAzimuth` | 60 | 度 | 太陽の方位（ワールドの −z から +x の向きへ） |
| `light.sunIntensity` | 1.9 | 強さ | 太陽（`DirectionalLight`）の強さ |
| `light.hemiIntensity` | 2.0 | 強さ | 空の光（`HemisphereLight`）の強さ |
| `light.sunColor` | 0xffd3a8 | 色 | 太陽の色（朝日の金色。REQ-SNOW-11） |
| `light.skyLight` | 0xa8c3ee | 色 | 空の光の空の色（青） |
| `light.groundLight` | 0xf3e3d3 | 色 | 空の光の地面の色（雪の照り返し） |
| `light.skyZenith` | 0x6f9bd8 | 色 | 空の上の色（REQ-SNOW-10） |
| `light.skyHorizon` | 0xdde3ee | 色 | 地平線の霞の色。背景とフォグの色にも使う |
| `light.sunTint` | 0xffc79a | 色 | 太陽の側の空の杏色、雪山の朝日、光のにじみの色 |
| `light.mountainSnow` | 0xf4f6fb | 色 | 遠くの雪山の雪の色 |
| `light.shadowHeight` | 0.9 | m | ソリの影の長さを決める高さ |
| `light.dustCount` | 240 | 個 | 細氷の粒の数（REQ-SNOW-12） |
| `light.dustSize` | 0.035 | m | 細氷の粒の大きさ |
| `light.leak` | 0.45 | 倍 | 光のにじみの強さ（REQ-SNOW-13） |
| `light.vignette` | 0.22 | 割合 | 周辺減光の強さ |
| `light.gradeContrast` | 0.14 | 割合 | 色の仕上げの S 字コントラスト（起動時に決める） |
| `light.gradeSaturation` | 1.09 | 倍 | 色の仕上げの彩度（起動時に決める） |
| `light.gradeGlow` | 0.26 | 割合 | 明るい所の暖かい肩の強さ（起動時に決める） |
| `light.gradeGlowStart` | 0.66 | 表示の輝度 | 明るい所の肩が掛かり始める明るさ（起動時に決める） |

## テスト方針
| REQ | 種類 | 内容 |
|---|---|---|
| REQ-SNOW-01 | unit | `snowAmount` が上向きほど多く、横・下向きは 0。`hasSnowCover` の対象。`ModelFactory` の decorate が対象にだけ効き、ソリのマテリアルは変わらない。`groundShade`（足元で groundAo、高さ groundAoHeight で 1、単調）、接地 AO の uniform がシェーダーに渡る |
| REQ-SNOW-07 | unit / e2e / manual | `wrapDiffuse`（裏側まで回り込む、wrap 0 で通常の拡散）、`rimLight`（斜めほど強い、R で弱まる）、`packedAmount`、`iceSheen`（未踏で 0、H に近いほど強い）、`cavityAO`（押し固め・路肩で下がり、下限 aoMin）。見た目は実機 |
| REQ-SNOW-10 | unit / e2e / manual | `buildMountainRing`：決まった形、2列、高さの範囲、ぐるりと閉じる、奥の列が先。見た目は実機 |
| REQ-SNOW-11 | unit / manual | `sunShadow`：太陽と逆向き、低いほど長い、上限。見た目は実機 |
| REQ-SNOW-12 | unit / e2e / manual | `wrapInBox`：どんな位置も箱の中に折り返す、箱の中は変わらない。見た目は実機 |
| REQ-SNOW-13 | unit / e2e / manual | `sunFacing`：後ろで 0、前で 1、単調。見た目は実機 |
| NFR-SNOW-02 | e2e / manual | 既存の E2E（シェーダーのエラーがない、プレイ中に新しいシェーダーを作らない）。デバッグ表示のドローコール、実機の FPS |
| REQ-SNOW-08 | unit / e2e / manual | `applyLook` が CustomToneMapping（ACES → 色の仕上げに差し替わる）・露出・sRGB を設定し、後処理へ同じ値を渡す。`gradeColor`：0 と 1 は動かない、黒を締め明るい所を暖かく持ち上げる、彩度が上がる、単調。`sunDirection` の高度と方位、調整値の露出が 0.85〜0.90。見た目は実機 |
| REQ-SNOW-02 | e2e / manual | 既存の E2E（シェーダーのエラーが出ない）。見た目は実機 |
| REQ-SNOW-05 | unit | `bankHeight`：道の端で 0、頂上で最大、遠くで fieldHeight。`bankJitter` が範囲内で決まった値。`buildBankedGround`：道幅の内側に頂点がない、道の端の頂点の高さが道路と同じ |
| REQ-SNOW-03 | unit | `SnowField`：ソリの幅いっぱいの R と滑走部のさらに深い R、幅の外の未踏、幅の外側の G、曲がる外側の G が強い、空中では変わらない、着地の凹み、回復、前の行の消去、距離が戻ったら消える、8bit への変換。`snowHeight` の式 |
| REQ-SNOW-06 | e2e / manual | 既存の E2E（シェーダーのエラーが出ない）。見た目と継ぎ目は実機 |
| REQ-SNOW-09 | unit / manual | `roadRelief`：大きさの範囲、x に対して直線、決まった値、場所で変わる。`fieldRelief`：0 以上、道の端の近くで 0、最大以下。`buildBankedGround`：道の端の頂点が道路の起伏と同じ高さ。`buildStripGeometry`：起伏が乗る |
| REQ-SNOW-04 | unit | `carveRate`：空中と遅いときは 0、横の速さに対して単調、最高速度で 1 |
| NFR-SNOW-01 | e2e / manual | 既存の E2E。デバッグ表示のドローコール、実機の FPS |

- 2026-12-05：急旋回（002 REQ-SLED-22）のときは、曲がるときの雪煙の量に `1 + 1.5 × |振り出し|` を掛ける（002 design「急旋回」）。また、002 で横の速さの上限（`sled.maxLateralSpeed`）を 16 → 7.5 m/s に下げたので、`carveRate` はふつうのドラッグの最高速で 1 になる
