---
id: 001-project-setup
status: approved
owner:               # 執筆中の担当（例：claude@claude/002-design）。空なら誰も作業していない
updated: 2026-12-04
---

# 001 プロジェクト基盤 — 要件

## 概要
開発、テスト、デプロイの土台を作る。
**仮アセットで組んだ住宅街の道路** をスマホの縦画面で表示し、Cloudflare Workers から配信できる状態にする（M0）。

## 関連
- steering: [tech.md](../../steering/tech.md)、[structure.md](../../steering/structure.md)、[assets.md](../../steering/assets.md)
- ADR: [0001](../../decisions/0001-use-threejs.md)、[0002](../../decisions/0002-cloudflare-workers-static-assets.md)、[0003](../../decisions/0003-separate-sim-from-render.md)
- 依存する機能: なし
- 後続: 010-deploy（CIによる自動デプロイ）

## ユーザーストーリー
- **US-1**: 開発者として、ローカルで開発サーバーを動かし、**スマホ実機からも**確認したい。操作感の調整には実機が欠かせないから。
- **US-2**: 開発者として、型チェック、lint、テスト、ビルドを1コマンドずつで実行したい。仕様を満たしているかを機械的に確かめたいから。
- **US-3**: 開発者として、手動で1コマンドでデプロイしたい。本番URLで早く実機確認したいから。
- **US-4**: 開発者として、仮アセットを並べた住宅街を見たい。縮尺や見え方を早めに確かめ、後で本番アセットに差し替えやすくしたいから。
- **US-5**: プレイヤーとして、スマホで開いたときに、スクロールやズームで画面が崩れないでほしい。

## 受け入れ基準

### 開発環境

#### REQ-SETUP-01 開発サーバー
WHEN 開発者が `npm run dev` を実行したとき
THE SYSTEM SHALL ホットリロード付きの開発サーバーを起動し、同じLAN内の端末からアクセスできるアドレスを表示する

- 検証: manual
- 対応ストーリー: US-1

#### REQ-SETUP-02 本番ビルド
WHEN 開発者が `npm run build` を実行したとき
THE SYSTEM SHALL `dist/` に静的ファイル一式を出力する

- 検証: e2e（ビルド成果物を配信してテストする）
- 対応ストーリー: US-2

#### REQ-SETUP-03 型チェック
WHEN 開発者が `npm run typecheck` を実行したとき
THE SYSTEM SHALL TypeScript の strict モードで型チェックを行い、エラーがあれば失敗する

- 検証: manual（CIで常時実行）
- 対応ストーリー: US-2

#### REQ-SETUP-04 lint と依存の制約
WHEN 開発者が `npm run lint` を実行したとき
THE SYSTEM SHALL ESLint と Prettier の検査を行う
AND `src/sim/` 内のファイルが `three` や `src/render/`・`src/ui/`・`src/audio/` を import していたら失敗する

- 検証: manual（制約に違反するファイルを一時的に置き、失敗することを確認する）
- 対応ストーリー: US-2

#### REQ-SETUP-05 単体テスト
WHEN 開発者が `npm run test` を実行したとき
THE SYSTEM SHALL Vitest で `tests/unit/` のテストを実行する

- 検証: manual
- 対応ストーリー: US-2

#### REQ-SETUP-06 E2Eテスト
WHEN 開発者が `npm run test:e2e` を実行したとき
THE SYSTEM SHALL Playwright で、スマホ縦画面サイズ（390×844）でページを開き、canvas が表示されることと、コンソールにエラーが出ないことを検証する

- 検証: e2e
- 対応ストーリー: US-2

#### REQ-SETUP-07 トレーサビリティの確認
WHEN 開発者が `npm run trace` を実行したとき
THE SYSTEM SHALL `specs/features/*/requirements.md` の REQ ID を集め、テスト名に一度も出てこない ID のうち、検証方法が unit または e2e のものを一覧表示する

- 検証: unit
- 対応ストーリー: US-2

### デプロイ

#### REQ-SETUP-08 手動デプロイ
WHEN 開発者が `npm run deploy` を実行したとき
THE SYSTEM SHALL ビルドしてから `wrangler deploy` で `dist/` を Cloudflare Workers の Static Assets として配信する

- 検証: manual（本番URLを実機で開く）
- 対応ストーリー: US-3

### 画面と表示

#### REQ-SETUP-09 全画面canvas
THE SYSTEM SHALL WebGL の canvas を表示領域いっぱいに表示する
AND 画面サイズが変わったら、描画解像度とカメラのアスペクト比を追従させる
AND devicePixelRatio は調整値の上限（初期値2）を超えないようにする

- 検証: e2e
- 対応ストーリー: US-5

#### REQ-SETUP-10 ブラウザ操作の抑止
THE SYSTEM SHALL ページのスクロール、引っ張り更新、ピンチズーム、ダブルタップズーム、長押しメニュー、テキスト選択を無効にする

- 検証: manual（iOS Safari と Android Chrome で確認する）
- 対応ストーリー: US-5

#### REQ-SETUP-11 セーフエリア
THE SYSTEM SHALL DOMのオーバーレイを、ノッチやホームバーと重ならない位置（セーフエリアの内側）に配置する

- 検証: manual
- 対応ストーリー: US-5

#### REQ-SETUP-12 横向き時の案内
WHILE タッチ主体の端末（`(pointer: coarse)`）が横向き（幅 > 高さ）のとき
THE SYSTEM SHALL 「縦向きにしてください」というオーバーレイを表示する

- 検証: e2e（タッチ端末を模した横長のビューポートで表示され、PC の横長ビューポートでは表示されないことを確かめる）
- 対応ストーリー: US-5

#### REQ-SETUP-19 PC での縦長表示
WHILE タッチ主体でない端末で、表示領域が縦長の比率（9:19.5）より横長のとき
THE SYSTEM SHALL 縦横比 9:19.5 の表示領域を画面の中央に置き、左右を背景色で埋める

- 検証: e2e
- 対応ストーリー: US-5

#### REQ-SETUP-13 WebGL2 非対応
IF ブラウザが WebGL2 に対応していない
THEN THE SYSTEM SHALL 3D の初期化を行わず、非対応である旨のメッセージを表示する

- 検証: unit（判定関数）

### 仮アセット

#### REQ-SETUP-14 アセットIDの一元管理
THE SYSTEM SHALL [assets.md](../../steering/assets.md) に載っているすべてのアセットIDを、コード上の1か所で型として定義する

- 検証: unit（定義済みの ID 一覧が assets.md の一覧と一致することを確かめる）
- 対応ストーリー: US-4

#### REQ-SETUP-15 仮アセットの生成
WHEN 描画層がアセットIDを指定してモデルを要求したとき
THE SYSTEM SHALL assets.md の「仮の形」「色」に従ったプリミティブのメッシュを返す
AND 未定義のIDなら、目立つ色（マゼンタ）の箱を返し、開発ビルドでは警告を出す

- 検証: unit（すべてのIDでメッシュが返り、寸法が表のとおりであること）
- 対応ストーリー: US-4

#### REQ-SETUP-16 glTFへの差し替え口
WHERE `public/assets/models/<asset-id>.glb` が存在する
THE SYSTEM SHALL 仮アセットの代わりにその glTF を使う
AND 読み込みに失敗したら仮アセットに戻す

- 検証: unit（ファクトリの切り替えロジック）
- 対応ストーリー: US-4

#### REQ-SETUP-17 住宅街のデモシーン
WHEN ページを開いたとき
THE SYSTEM SHALL 仮アセットで組んだ住宅街の直線道路を表示する。具体的には次の要素を含む
- 雪道
- 両側のブロック塀と生け垣
- 一軒家とアパート
- 電柱と電線
- 自販機
- 道路上のソリ（`player.sled`）

AND カメラをソリの後方上空に置き、景色を一定速度で手前に流して、前進しているように見せる

- 検証: e2e（canvas が描画されていること）、manual（見た目）
- 対応ストーリー: US-4

### 開発用ツール

#### REQ-SETUP-18 デバッグ表示
WHERE 開発ビルドである
THE SYSTEM SHALL FPS とドローコール数の表示、調整用の lil-gui パネルを提供する
AND 本番ビルドには、これらのコードを含めない

- 検証: manual（本番バンドルに lil-gui が含まれないことをビルドサイズの出力で確認する）

## 非機能要件

### NFR-SETUP-01 初回ダウンロードサイズ
THE SYSTEM SHALL M0 時点で、初回ダウンロードを gzip 後 1MB 以下に抑える

- 検証: manual（ビルド出力のサイズを確認する）

### NFR-SETUP-02 デモシーンの描画性能
THE SYSTEM SHALL デモシーンを、ミドルレンジのスマホで 60fps で描画する

- 検証: manual（実機で FPS 表示を確認する）

## スコープ外
- ソリの操作（002）とカメラの追従（003）
- ステージの生成ロジック（004）。デモシーンの配置は固定、または単純な繰り返しでよい
- CI による自動デプロイ、プレビューURL（010）
- 本番アセットの制作

## 未決事項
| # | 論点 | 推奨案 | 状態 |
|---|---|---|---|
| Q1 | Workers のプロジェクト名 | `suraidaaaa`（実際のデプロイ先に合わせる。当初案は `jet-sled`） | 決定（2026-12-04、オーナーがデプロイした Worker 名に合わせた） |
| Q2 | Node.js のバージョン | 現行 LTS に固定し、`.nvmrc` と `package.json` の `engines` に書く | 決定（推奨案） |
| Q3 | デモシーンを道路の繰り返しにするか | 一定区間をループさせる（チャンク方式の本実装は 004 で行う） | 決定（推奨案） |

## 変更履歴
| 日付 | 内容 |
|---|---|
| 2026-12-04 | 初版 |
| 2026-12-04 | 設計時の提案 C1・C2 を反映：REQ-SETUP-12 の条件をタッチ主体の端末に限定、REQ-SETUP-19（PC での縦長表示）を追加 |
| 2026-12-04 | Q1：Worker 名を、オーナーが実際にデプロイした `suraidaaaa`（https://suraidaaaa.subaccount1.workers.dev/）に合わせた。`npm run deploy` が別の Worker を作らないようにするため |
