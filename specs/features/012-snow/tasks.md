---
id: 012-snow
status: approved
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
updated: 2026-12-05
---

# 012 雪の表現 — タスク

## 実装
- [x] T-SNOW-01 tuning の `snow` セクション、`snowCover.ts`、`ModelFactory` の decorate (REQ-SNOW-01)
- [x] T-SNOW-02 `snowSurface.ts` と `CourseGround` への適用 (REQ-SNOW-02)
- [x] T-SNOW-03 `TrailPoints`、`SledTrail` (REQ-SNOW-03)
- [x] T-SNOW-04 `carveRate`、`CarveSpray` と GameView への接続 (REQ-SNOW-04, NFR-SNOW-01)
- [x] T-SNOW-05 わだちと圧雪の凹凸の陰影（`snowSurface.ts`）、tuning の追加分 (REQ-SNOW-02)
- [x] T-SNOW-06 `bank.ts`、`buildBankedGround`、GameView での地面の作り直し (REQ-SNOW-05)
- [x] T-SNOW-07 Lambert の雪の地面と青みの陰（`snowSurface.ts`）、tuning の追加分 (REQ-SNOW-02)
- [x] T-SNOW-08 `sampleTrail`、`NearSnow`（近くの路面とソリの溝）、遠くの道路の discard、`SledTrail` の削除 (REQ-SNOW-03, REQ-SNOW-06, NFR-SNOW-01)
- [x] T-SNOW-09 `SnowField`（動的なハイトマップ）と、NearSnow での書き込み・テクスチャ・シェーダーへの接続。`TrailPoints`、`sampleTrail` の削除 (REQ-SNOW-03, REQ-SNOW-06)
- [x] T-SNOW-14 車のわだち（`snow.rut*`、シェーダーの rut）を外す (REQ-SNOW-02)
- [x] T-SNOW-15 `palette.ts`、雪の地面と上向きの面の雪のシェーダーをパレット・帯・質感の細部に変える、tuning の追加分 (REQ-SNOW-07, REQ-SNOW-01, REQ-SNOW-02)（T-SNOW-18 で置き換え）
- [x] T-SNOW-17 `SnowField` を R・G の 512 × 512 に作り直す。NearSnow の 8bit テクスチャと行ごとの送信、近くの路面の高さの式と有限差分の法線、`texelFetch` をやめる (REQ-SNOW-03, REQ-SNOW-06, NFR-SNOW-01)
- [x] T-SNOW-18 `snowShading.ts`、雪の地面と上向きの面の雪のシェーダーをラップディフューズ・リム光・きらめき・押し固めの青みに変える。`palette.ts` の削除、tuning の入れ替え、デバッグパネル (REQ-SNOW-07, REQ-SNOW-01, REQ-SNOW-02)
- [x] T-SNOW-19 `look.ts`（ACES、露出、太陽の向き）、tuning の `light`、GameView の光、画面効果の後処理のトーンマッピング (REQ-SNOW-08)
- [x] T-SNOW-21 `relief.ts`、道路と地面のジオメトリ、近くの路面、ソリ・雪煙・障害物の高さへの起伏の反映、tuning の追加分 (REQ-SNOW-09, REQ-SNOW-05, REQ-SNOW-06)
- [x] T-SNOW-23 ソリの底全体の筆、ソリの前の端から押す、ソリの沈み込み、雪の深さ 0.18m (REQ-SNOW-03)
- [x] T-SNOW-25 `sky.ts`（`SkyDome`、`DistantMountains`、`buildMountainRing`）、背景とフォグの色、tuning の `light` の色 (REQ-SNOW-10, NFR-SNOW-02)
- [x] T-SNOW-26 朝の光の色（太陽、空の光）と、`sunShadow`・`SledView` の長い影 (REQ-SNOW-11)
- [x] T-SNOW-27 `DiamondDust`（細氷のきらめき） (REQ-SNOW-12, NFR-SNOW-02)
- [x] T-SNOW-28 `LightLeak`（光のにじみと周辺減光） (REQ-SNOW-13, NFR-SNOW-02)
- [x] T-SNOW-30 PR #1（道の雪の質感）の取り込みの整理：車のわだちを消し（REQ-SNOW-02）、風紋・路肩の盛り上がり・氷の光沢・簡易 AO・2 層のきらめきの調整値を tuning の `snow` に移す (REQ-SNOW-02, REQ-SNOW-07)
- [x] T-SNOW-31 PR #2（街の写実化と平成デジカメ風の仕上げ）を、後処理のパスを足さずに作り直して取り込む：色の仕上げをトーンマッピングの中で掛け（後処理のフレームとワイプも同じ）、建物の足元の接地 AO と壁のムラの調整値を tuning に置く (REQ-SNOW-01, REQ-SNOW-08, NFR-SNOW-02)

## テスト
- [x] T-SNOW-10 snowAmount、hasSnowCover、decorate、TrailPoints、carveRate の単体テスト (REQ-SNOW-01, REQ-SNOW-03, REQ-SNOW-04)
- [x] T-SNOW-11 bankHeight、bankJitter、buildBankedGround の単体テスト (REQ-SNOW-05)
- [x] T-SNOW-12 sampleTrail の単体テスト (REQ-SNOW-03)（T-SNOW-13 で置き換え）
- [x] T-SNOW-13 SnowField の単体テスト（TrailPoints、sampleTrail のテストを置き換える） (REQ-SNOW-03)
- [x] T-SNOW-16 paletteAt、bandTone、snowTone の単体テスト (REQ-SNOW-07)（T-SNOW-20 で置き換え）
- [x] T-SNOW-20 SnowField（R・G）、snowShading、look の単体テスト。palette のテストの削除 (REQ-SNOW-03, REQ-SNOW-07, REQ-SNOW-08)
- [x] T-SNOW-22 roadRelief、fieldRelief、起伏を乗せた地面と道路の単体テスト (REQ-SNOW-09)
- [x] T-SNOW-24 SnowField のソリの底全体の筆の単体テスト (REQ-SNOW-03)
- [x] T-SNOW-29 buildMountainRing、sunShadow、wrapInBox、sunFacing の単体テスト (REQ-SNOW-10〜13)
- [x] T-SNOW-32 iceSheen、cavityAO、色の仕上げ（lookGrade）、接地 AO の単体テスト (REQ-SNOW-01, REQ-SNOW-07, REQ-SNOW-08)

## 手動検証（実機）
| 項目 | 対応 | 端末 | 結果 | 日付 |
|---|---|---|---|---|
| 晴れた雪山の朝の空気感がある（空のグラデーション、遠くの雪山、朝日の色、青い陰） | REQ-SNOW-10, REQ-SNOW-11 | iPhone / Android | | |
| ソリの長い影が自然に見える（障害物に重なっても気にならない） | REQ-SNOW-11 | iPhone / Android | | |
| 細氷のきらめきがきれいで、邪魔にならない | REQ-SNOW-12 | iPhone / Android | | |
| 光のにじみと周辺減光が自然（白っぽくなりすぎない） | REQ-SNOW-13 | iPhone / Android | | |
| 朝の空気感を加えても FPS が保たれる | NFR-SNOW-02 | ミドルレンジのスマホ | | |
| 屋根や塀の上に雪が積もって見える。ソリや取得物は白くならない | REQ-SNOW-01 | iPhone / Android | | |
| 道路が圧雪に見え、道幅が分かる。きらめきがうるさくない | REQ-SNOW-02 | iPhone / Android | | |
| でこぼこに陰影があり、雪に厚みがある。土手が自然で、遠くでちらつかない | REQ-SNOW-02, REQ-SNOW-05 | iPhone / Android | | |
| ソリの跡が2本の溝として滑走部から出て、縁が盛り上がり、横の動きで曲がる。曲がる外側の縁が高い | REQ-SNOW-03 | iPhone / Android | | |
| 近くの路面に凹凸があり、遠くの道路や土手との継ぎ目が見えない。ソリが雪に埋もれない | REQ-SNOW-06 | iPhone / Android | | |
| 横に動くと外側に雪煙が上がる | REQ-SNOW-04 | iPhone / Android | | |
| 雪がもふもふに見える：柔らかい陰影、未踏の雪のリム光、きらめき、押し固めた溝の青み。日向はアイボリー〜ペールブルー、陰はアイスブルー | REQ-SNOW-07 | iPhone / Android | | |
| 雪が白飛びせず、斜光で凹凸と溝の縁がくっきり見える。画面効果の出入りで明るさが跳ねない。家やソリの色が沈みすぎない | REQ-SNOW-08 | iPhone / Android | | |
| 道路の雪がゆるやかにうねり、道の外に吹きだまりがある。ソリや障害物が埋もれたり浮いたりせず、道路・近くの路面・土手の継ぎ目に段差がない | REQ-SNOW-09 | iPhone / Android | | |
| 雪の表現を入れても FPS が保たれる | NFR-SNOW-01 | ミドルレンジのスマホ | | |

## 完了条件
- [x] すべてのタスクが完了している
- [x] 品質ゲートが通る
- [ ] すべての受け入れ基準を検証済み
- [ ] status を implemented にし、specs/README.md の一覧を更新した

## 作業ログ

### 2026-12-04 claude@claude/gallant-davinci-larg6o
- 完了: T-SNOW-01〜04、T-SNOW-10（REQ-SNOW-01〜04、NFR-SNOW-01）
- 確認: 開発サーバーでスクリーンショットを撮り、塀の上の雪、圧雪の道路（わだち、まだら）と道の外の新雪の境目、ソリの跡、雪煙が出ること、シェーダーのエラーが出ないことを確認（ソフトウェア描画のため FPS と動きは未確認）
- 追加した描画: ソリの跡と雪煙の2つ（ドローコール +2）。雪の積もりと路面は既存のマテリアルへのシェーダー差し込みなので増えない
- 次にやること: 実機での手動検証（上の表）。屋根の雪はカメラの高さからはほとんど見えないため、見え方を実機で確認する

### 2026-12-04 claude@claude/gallant-davinci-larg6o（雪の厚みと凹凸）
- オーナーの指示「路面の雪は少し厚みのある雪に。立体感を出して欲しい」による（REQ-SNOW-02 を変更、REQ-SNOW-05 を追加）
- 完了: T-SNOW-05、T-SNOW-06、T-SNOW-11
- わだちの溝と縁、圧雪のでこぼこ、道の外の吹きだまりを、法線を傾けて陰影にした。トゥーンの3段の陰影に埋もれるため、滑らかな明暗（`snow.relief`）も足した
- 道の外の雪を 0.12m 高くし、両脇に土手（高さ 0.4m ± 35%）を盛った。地面のメッシュは1つのまま（ドローコールは増えない）
- 確認: 開発サーバーのスクリーンショットで、でこぼこ、わだち、土手の陰影が出ること、シェーダーのエラーがないことを確認。三角形は約 127k → 163k（地面の土手の分）
- 手動検証が必要: 実機で、立体感、遠くでのちらつき、電柱や自販機の根元の埋まり方、FPS（三角形の増加分と、路面のシェーダーの重さ）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（参考画像の雪）
- オーナーの参考画像「例としてこんな感じの雪の表現にして」による（REQ-SNOW-02、03 を変更、REQ-SNOW-06 を追加）
- 完了: T-SNOW-07、T-SNOW-08、T-SNOW-12
- 雪の地面を Lambert の柔らかい陰影にし、太陽に背いた面を青くした。ソリの近くの道路を細かい格子で実際に凹凸させ、ソリの溝（縁の盛り上がり付き）を刻んだ。色の帯の跡（SledTrail）は削除
- 確認: スクリーンショットで、柔らかい陰影、溝、土手の青い縁、ソリの影が埋もれないこと、シェーダーのエラーがないことを確認
- 手動検証が必要: 実機で見た目、継ぎ目、FPS（近くの路面 約1.3万頂点と、路面のシェーダーの重さ）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（動的なハイトマップ）
- オーナーの指示「動的なハイトマップを使ってゆきのもふもふ感を実現して」による（REQ-SNOW-03 を変更）
- 完了: T-SNOW-09、T-SNOW-13
- `SnowField`（道に沿った輪のハイトマップ、96 × 128 マス）に、ソリの底と滑走部で毎フレーム押し固めを書き込み、押しのけた雪を溝の外側に塊として積み、積もった雪だけを少しずつ崩す。着地で凹みを付ける。R16F のテクスチャで近くの路面に渡す。`TrailPoints`、`sampleTrail` は削除
- 確認: スクリーンショットで、ソリの後ろの2本の溝、押し固めた底、明るく盛り上がった縁を確認。シェーダーのエラーなし
- 気づいたこと: ソフトウェア描画（約 5FPS）では1フレームに 5m 以上進むため、跡をつなぐ上限を 10m にした
- 手動検証が必要: 実機で、跡と縁のもふもふ感、着地の凹み、横に滑ったときの削れ方、ソリの影の端が縁に少し隠れないか、FPS（毎フレームのハイトマップの書き込みと送信）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（わだちを外す）
- オーナーの指示「道の真ん中に最初から跡なくていいや」による（REQ-SNOW-02 を変更）
- 完了: T-SNOW-14。車のわだち（シェーダー、`snow.rutOffset`、`rutWidth`、`rutDarken`、`rutDepth`）を削除。道に残る跡はソリの跡だけ
- 確認: スクリーンショットで、前方の道路に跡がなく、ソリの後ろだけに溝が残ることを確認。三角形は約 195k（近くの路面の頂点を細かくした分を含む）
- 手動検証が必要: 実機での FPS

### 2026-12-04 claude@claude/gallant-davinci-larg6o（雪の配色と質感）
- オーナーの指示「雪のシェーダーの品質を高める。配色は添付画像を参考にすること。最終的にこのゲームはトゥーン＆写実的な質感にします」による（ADR 0005、product.md D2 を変更、REQ-SNOW-07 を追加）
- 完了: T-SNOW-15、T-SNOW-16
- 雪の地面（道路、道の外、近くの路面）は光の計算の結果を使わず、パレット Fuji morning（#F4EAE2 → #3E5079）上の位置で色を決める。日の当たり方と凹みの深さで紺の側に進め、5.5% ごとの明るさの帯と淡い等高線を付けた。近くだけ、雪の粒（法線のゆらぎ）、きらめき（ハーフベクトルに向いた小さな面）、斜めからの照り返しを足した。上向きの面の雪も、光の計算のあとでパレットの色に寄せる
- 調整: 最初の値（roadTone 0.1、shadeRange 0.55、cavityTone 0.3）では道路が赤みに寄りすぎ、溝が紺になりすぎたため、0.05、0.5、0.22 にした。粒で帯の境目がうねるため、帯は粒を足す前の法線で決めるようにした（design に追記）
- 確認: スクリーンショットで、クリーム色の道路と道の外、溝と土手の陰の青紫、帯の線、きらめきを確認。シェーダーのエラーなし
- 手動検証が必要: 実機で、帯と線がうるさくないか、きらめきの量、空とフォグ（まだパレットに合わせていない）との調和、FPS（フラグメントシェーダーのノイズの回数が増えた）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（動的圧雪ともふもふのシェーディング）
- オーナーの技術仕様「もふもふした3D雪原とリアルタイム圧雪システム」と指示「雪はこのプロンプトを参考にして作り直して」による（ADR 0006 を追加、REQ-SNOW-03、07 を書き換え、REQ-SNOW-08 を追加）
- 完了: T-SNOW-17〜20
- `SnowField` を R（沈み込み）・G（盛り上がり）の 512 × 512 に作り直した。2本の滑走部の筆と外周の輪、曲がる外側の盛り上がりの強調、着地の凹み、任意の回復（初期値は回復しない）。8bit の RGBA テクスチャの書き換えた行だけを `addUpdateRange` で送る。近くの路面の高さは − R × 深さ ＋ G × 盛り上がり、法線はハイトマップ3回読みの有限差分
- 雪の地面は、ラップディフューズ、未踏の雪に強いリム光、ハーフベクトルのきらめき、押し固めた所の青み（アイスブルー〜スレートブルー）で塗る。パレット「Fuji morning」と明るさの帯は雪から外した（`palette.ts` を削除）
- 描画全体を ACES Filmic、露出 0.88 にし、太陽を高度 22°・右前方の斜光にした。画面効果の後処理でも同じ ACES を掛ける。雪のシェーダーは GLSL ES 1.00 の範囲（`texelFetch` をやめ、ループなし）
- 移動中の接地位置の雪煙は、既存の 006 の雪しぶきをそのまま使う（REQ-SNOW-04 に記載）。歩行の足跡はスコープ外（歩くキャラクターがいない）
- 調整: 最初の値では雪が灰色がかり、溝の青が濃すぎたため、snowColor 0xf6eee1、packedColor 0x8ea2c2、packedTint 0.5、sunIntensity 1.9 にした
- 確認: スクリーンショットで、2本の溝と縁の盛り上がり、溝の青み、白飛びしない雪、家の色が沈みすぎないことを確認。シェーダーのエラーなし
- 手動検証が必要: 実機で、もふもふ感、溝の縁の光と陰、きらめきの量、画面効果の出入りで明るさが跳ねないか、FPS（512 × 512 の行ごとの送信、フラグメントのテクスチャ読み3回とノイズ）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（雪の起伏）
- オーナーの指示「マップ中の雪にある程度起伏をつけて」による（REQ-SNOW-09 を追加）
- 完了: T-SNOW-21、T-SNOW-22
- `relief.ts`：道路の雪のうねり（±0.15m、長さ 14m）と横の傾き（±2%）、道の外の吹きだまり（0〜0.4m、土手の外側からなだらかに）。遠くの道路と地面のジオメトリ、近くの路面の行（高さと横の傾き）に乗せた。ソリ、障害物、取得物、雪煙、火花も起伏に合わせて描く。ソリの前後の傾きにも起伏の傾きを足した。sim は変えていない
- 継ぎ目：近くの路面、ソリ、障害物は、遠くの道路の行（2m ごと）の値を直線でつないだ起伏を使い、高さをぴったり合わせた
- 地面の頂点の列を左右 5 列ずつ足した（吹きだまりの形のため）。三角形は約 195k → 228k
- 調整: 最初の値（±0.1m、16m、0.35m）ではゲームのカメラからほとんど見えなかったため、0.15m、14m、0.4m にした
- 確認: スクリーンショットで、前方の道路のうねりの陰影、土手のうねり、コインが道路の起伏に沿うこと、継ぎ目の段差がないこと、シェーダーのエラーがないことを確認
- 手動検証が必要: 実機で、うねりの見え方、ソリと障害物が埋もれたり浮いたりしないか、家々の間から見える吹きだまり、FPS（三角形の増加分）

### 2026-12-04 claude@claude/gallant-davinci-larg6o（ソリの底全体の押し固め）
- 完了: T-SNOW-23, T-SNOW-24（REQ-SNOW-03）
- オーナーの指示「ソリの移動跡しか今圧雪しない。ソリ全体が圧接するように。雪の深さは今の1.8倍に」による
- SnowField：ソリの幅（±hullWidth 0.4m）を hullPress 0.8 で押し、滑走部はさらに深く（R = 1）。盛り上がりはソリの幅の端の外側（rimRadius 0.1m）。筆はソリの前の端（stampOffset 0.8m）に置く。着地の凹みはソリの中心に付ける
- ソリ（体と影）は、ソリの中心の下の沈み込み（R × snowDepth）だけ低く描く（NearSnow.depthUnder、1秒に 12 の速さで追う）。sim は変えない
- snowDepth 0.1m → 0.18m。調整パネルに hullWidth、hullPress、hullEdge、stampOffset を追加
- 手動検証が必要: 実機で、ソリの幅いっぱいの溝の見え方、ソリが溝に沈んで見えること、溝の壁の陰、曲がるときの外側の盛り上がり

### 2026-12-05 claude@claude/gallant-davinci-larg6o（晴れた雪山の朝）
- オーナーの指示「アセットとかはローポリだけど、ライティングや画面効果でとかで雪山の朝の空気感を出したい。(スマホで動く範囲内)」と選択（朝の空と遠くの雪山、朝の光の色、細氷のきらめきと光のにじみ）による（ADR 0008）
- 完了: T-SNOW-25〜29（REQ-SNOW-10〜13、NFR-SNOW-02）
- テスト: tests/unit/render/scene/morning.test.ts
- 追加したドローコール：空、雪山、細氷、光のにじみの 4（デバッグ表示で 106〜107 → 111〜118）
- 開発ビルドの lil-gui の `light` フォルダーに、色・影の高さ・細氷・にじみ・周辺減光を追加した
- 手動検証が必要: 全体の色（白っぽさ、朝らしさ）、雪山の濃さ、影、細氷、にじみの強さ、実機の FPS
- 気づいた仕様の問題: product.md の O1（天候・時間帯）を、ADR 0008 に合わせて書き換えるには、オーナーの確認が要る

### 2026-12-05 claude@claude/gallant-davinci-larg6o（Antigravity の PR #1・#2 の取り込みの整理）
- 完了: T-SNOW-30, T-SNOW-31, T-SNOW-32（REQ-SNOW-01, 02, 07, 08、NFR-SNOW-02）
- PR #1（道の雪の質感）：車のわだちを消した（REQ-SNOW-02「最初から付いている跡は描かない」。オーナーの選択「わだちを消す」）。風紋・路肩の盛り上がりと陰・氷の光沢・簡易 AO・2 層のきらめきの調整値を tuning の `snow` に移し、uniform（vec4 を 4 つ）で渡す。lil-gui の snow に `detail` フォルダー
- PR #2（平成デジカメ風）：毎フレームの全画面の後処理パス（画面を 7 回読む）は、ADR 0008・NFR-SNOW-02・006 design と食い違うので入れず、オーナーの選択「軽く作り直してマージ」で作り直した。色の仕上げ（S 字コントラスト、彩度、明るい所の暖かい肩）は three の CustomToneMapping の中（ACES のあと）で掛ける。後処理のフレームは `lookTone` で同じ式、ワイプも同じ。明るい所の周りへのにじみの広がり・端の色収差・暗部の粒状感は、後処理が要るので入れていない
- 建物・塀・障害物の足元の接地 AO と壁のムラ（PR #2）はそのまま取り込み、調整値を tuning に置いた（`groundAo` など）。TS の `groundShade` が同じ式
- 色の仕上げのガンマは pow(1/2.2) ではなく sqrt と 2 乗（軽い）。ソフトウェア描画の E2E で、pow 版は音の E2E が 30 秒を約 1 秒超えた
- 手動検証が必要: 実機で、道の風紋と路肩、ソリの跡の氷の光沢、きらめきの 2 層、建物の足元の陰、色の仕上げ（黒が浮かない、雪が白飛びしない、眠くない）、FPS が落ちないこと
