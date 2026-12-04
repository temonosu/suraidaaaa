---
id: 001-project-setup
status: approved
owner:               # 執筆中の担当（例：claude@claude/002-design）。空なら誰も作業していない
updated: 2026-12-04
---

# 001 プロジェクト基盤 — 設計

## 概要
Vite、TypeScript、Three.js の静的サイトとして組み、`dist/` を Cloudflare Workers の Static Assets で配信する。
仮アセットは **データ（寸法・色・当たり判定）とメッシュ生成を分けて** 実装する。データは `config/`、メッシュの生成は `render/models/` に置く。
デモシーンは、住宅街の区間（タイル）を数枚並べて手前に流し続ける、単純なループにする。

---

## 要件への変更（2026-12-04 承認・反映済み）
設計中に見つけた要件の不足。設計と同時に承認され、requirements.md と structure.md に反映した。

| # | 対象 | 問題 | 提案 |
|---|---|---|---|
| C1 | REQ-SETUP-12 | 「幅 > 高さなら横向きの案内を出す」だと、PC のブラウザ（ふつうは横長）で常に案内が出て遊べない。product.md の「PCでも遊べる」と矛盾する | 条件を「**タッチ主体の端末**（`(pointer: coarse)`）が横向きのとき」に変更する |
| C2 | 新規 REQ-SETUP-19 | PC の横長ウィンドウでの表示方法が決まっていない | 「タッチ主体でない端末で表示領域が横長のときは、**縦長（9:19.5）の表示領域を画面中央に置き、左右は背景色で埋める**」を追加する。検証は e2e |
| C3 | structure.md | 仮アセットの定義（REQ-SETUP-14）の置き場所が構成図にない | `src/config/assets.ts` を追加する（下記「モジュール構成」）。steering の変更なので、承認されたら構成図を更新する |

---

## 対応する要件
| REQ | 設計上の対応箇所 |
|---|---|
| REQ-SETUP-01 | `package.json` の `dev`、`vite.config.ts` の `server.host: true` |
| REQ-SETUP-02 | `package.json` の `build`（`vite build`） |
| REQ-SETUP-03 | `tsconfig.json`、`tsconfig.sim.json`、`package.json` の `typecheck` |
| REQ-SETUP-04 | `eslint.config.js` の sim 用ルール、`tsconfig.sim.json`（DOM 型なし） |
| REQ-SETUP-05 | `vitest.config.ts`、`package.json` の `test` |
| REQ-SETUP-06 | `playwright.config.ts`、`tests/e2e/smoke.spec.ts` |
| REQ-SETUP-07 | `scripts/trace.ts`、`scripts/trace/lib.ts` |
| REQ-SETUP-08 | `wrangler.jsonc`、`package.json` の `deploy` |
| REQ-SETUP-09 | `src/render/scene/createRenderer.ts`、`src/render/scene/renderSize.ts` |
| REQ-SETUP-10 | `index.html` の viewport、`src/styles.css`、`src/core/browserGuards.ts` |
| REQ-SETUP-11 | `src/styles.css` の `env(safe-area-inset-*)`、viewport の `viewport-fit=cover` |
| REQ-SETUP-12 | `index.html` の `#rotate-overlay`、`src/styles.css` のメディアクエリ |
| REQ-SETUP-13 | `src/core/webglSupport.ts`、`src/ui/screens.ts` |
| REQ-SETUP-14 | `src/config/assets.ts` |
| REQ-SETUP-15 | `src/render/models/placeholderSpecs.ts`、`src/render/models/buildPlaceholder.ts` |
| REQ-SETUP-16 | `src/render/models/ModelFactory.ts`、`vite.config.ts` のモデル一覧プラグイン |
| REQ-SETUP-17 | `src/render/scene/DemoScene.ts` |
| REQ-SETUP-18 | `src/debug/`（開発ビルドのときだけ動的 import する） |
| NFR-SETUP-01 | three の個別 import、デバッグコードの除外 |
| NFR-SETUP-02 | インスタンシング、マテリアル共有、影なし |
| REQ-SETUP-19 | `src/styles.css` の `#app` のレイアウト |

---

## 技術選定の詳細

### バージョン（2026-12 時点）
| パッケージ | バージョン | 備考 |
|---|---|---|
| `three` / `@types/three` | `~0.187.0` | three はマイナー版ごとに破壊的変更があるため、マイナー版で固定する |
| `vite` | `^8.4` | — |
| `typescript` | `~6.0.3` | **7.x は使わない。** typescript-eslint 8.74 の対応範囲が `<6.1` のため |
| `vitest` | `^5.1` | 環境は node（ブラウザモードは使わない） |
| `@playwright/test` | `^1.65` | — |
| `eslint` / `@eslint/js` | `^10` | flat config |
| `typescript-eslint` | `^8.74` | — |
| `prettier` / `eslint-config-prettier` | `^3.10` / `^10` | — |
| `wrangler` | `^4` | devDependency に入れ、`npx` 経由で使う |
| `lil-gui` | `^0.21` | 開発ビルドのみで使う |

### Node.js
- `.nvmrc` は `24`（LTS）にする。
- `package.json` の `engines.node` は `>=22.18.0` にする。理由：Vite、Vitest、wrangler の下限が 22.12 であることに加え、`scripts/*.ts` を **Node の型除去機能で直接実行する**（22.18 以降はフラグ不要）ため。

### TypeScript の設定
- `tsconfig.json`：`strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`verbatimModuleSyntax`、`erasableSyntaxOnly`、`allowImportingTsExtensions`、`noEmit`、`lib: ["ES2023", "DOM", "DOM.Iterable"]`。対象は `src`、`tests`、`scripts`、各種設定ファイル。
- `tsconfig.sim.json`：`src/sim/**` と `src/config/**` だけを対象にし、`lib: ["ES2023"]`（**DOM の型を含めない**）、`types: []` にする。sim が DOM API を使うと型エラーになる。
- `erasableSyntaxOnly` により、enum、namespace、コンストラクタ引数プロパティを禁止する。Node の型除去で実行できる構文に揃えるため。

---

## モジュール構成
今回作成するファイル。依存の方向は structure.md に従う。

| ファイル | 層 | 責務 |
|---|---|---|
| `index.html` | — | viewport、`#app`（canvas の入れ物）、`#ui`（DOM オーバーレイ）、`#rotate-overlay`、`#unsupported` |
| `src/styles.css` | — | 全画面レイアウト、ブラウザ操作の抑止、セーフエリア、横向きの案内 |
| `src/main.ts` | — | 組み立て。WebGL2 の判定 → レンダラー → デモシーン → ループ → （開発時）デバッグ |
| `src/vite-env.d.ts` | — | `virtual:model-manifest` の型宣言 |
| `src/config/tuning.ts` | config | 調整値（`render`、`layout`、`demo` セクション） |
| `src/config/assets.ts` | config | アセットIDの一覧、カテゴリ、当たり判定（sim からも使う純粋なデータ） |
| `src/core/fixedStepper.ts` | core | 固定ステップの時間計算（純粋関数。テスト対象） |
| `src/core/loop.ts` | core | `requestAnimationFrame` を回し、fixedStepper で update と render を呼ぶ。ページ非表示中は止める |
| `src/core/webglSupport.ts` | core | WebGL2 の対応判定 |
| `src/core/browserGuards.ts` | core | ピンチ、ダブルタップ、長押しメニューなどの抑止 |
| `src/render/scene/createRenderer.ts` | render | WebGLRenderer の生成とリサイズ追従 |
| `src/render/scene/renderSize.ts` | render | 描画サイズとピクセル比の計算（純粋関数。テスト対象） |
| `src/render/scene/DemoScene.ts` | render | 住宅街のデモシーン |
| `src/render/models/placeholderSpecs.ts` | render | 仮アセットの見た目（パーツの形・寸法・色） |
| `src/render/models/buildPlaceholder.ts` | render | 見た目の定義から Three.js のジオメトリとメッシュを作る |
| `src/render/models/materials.ts` | render | トゥーンマテリアルのキャッシュ（色ごとに1つ共有） |
| `src/render/models/ModelFactory.ts` | render | アセットID → Object3D／InstancedMesh。glTF があればそれを使い、なければ仮アセットにする |
| `src/ui/screens.ts` | ui | 非対応メッセージの表示 |
| `src/debug/index.ts` | debug | FPS とドローコール数の表示、lil-gui |
| `scripts/trace.ts` | — | `npm run trace` の入口 |
| `scripts/trace/lib.ts` | — | 仕様とテストの解析（純粋関数。テスト対象） |
| `public/_headers` | — | キャッシュヘッダー |

---

## インターフェース

```ts
// src/config/assets.ts —— sim と render の両方から使う
export const ASSET_IDS = [
  'player.sled', 'player.rider', 'player.jet',
  'obs.kei-truck', 'obs.car', 'obs.utility-pole', 'obs.vending-machine',
  'obs.traffic-cone', 'obs.construction-sign', 'obs.trash-station', 'obs.bicycle',
  'pickup.coin', 'pickup.fuel',
  'gimmick.ramp', 'gimmick.boost-pad', 'gimmick.goal-gate',
  'env.road', 'env.road-mark-stop', 'env.block-wall', 'env.house', 'env.apartment',
  'env.hedge', 'env.curve-mirror', 'env.wires', 'env.snow-ground',
] as const;
export type AssetId = (typeof ASSET_IDS)[number];
export type AssetCategory = 'player' | 'obs' | 'pickup' | 'gimmick' | 'env';

/** [幅 X, 高さ Y, 奥行 Z]（m） */
export type Size3 = readonly [number, number, number];

export type Collider =
  | { kind: 'box'; size: Size3 }
  | { kind: 'cylinder'; radius: number; height: number }
  | { kind: 'sphere'; radius: number }
  | { kind: 'trigger'; size: Size3 }        // 乗ると発動する範囲
  | { kind: 'gate'; width: number; height: number }; // 通過判定の面

export interface AssetDef {
  id: AssetId;
  category: AssetCategory;
  collider: Collider | null;     // 背景は null
  variableLength?: boolean;      // ブロック塀など、Z 方向の長さを配置時に決めるもの
}
export const ASSETS: Readonly<Record<AssetId, AssetDef>>;
export function categoryOf(id: AssetId): AssetCategory; // ID の接頭辞から求める
```

```ts
// src/render/models/placeholderSpecs.ts —— 見た目だけ（sim からは使わない）
export type PartShape =
  | { kind: 'box'; size: Size3 }
  | { kind: 'cylinder'; radius: number; height: number; axis?: 'y' | 'z' }
  | { kind: 'cone'; radius: number; height: number }
  | { kind: 'capsule'; radius: number; length: number }
  | { kind: 'sphere'; radius: number }
  | { kind: 'plane'; width: number; depth: number }
  | { kind: 'wedge'; size: Size3 }   // ジャンプ台
  | { kind: 'prism'; size: Size3 };  // 三角屋根

export interface PartSpec {
  shape: PartShape;
  color: number;              // 0xRRGGBB
  emissive?: boolean;         // 取得物などの発光
  position?: Size3;           // アセット原点（底面中心）からの位置。省略時は [0,0,0]
  rotation?: Size3;           // オイラー角（rad）
}
export const PLACEHOLDER_SPECS: Readonly<Record<AssetId, readonly PartSpec[]>>;
```

```ts
// src/render/models/ModelFactory.ts
export interface ModelFactory {
  /** glTF の読み込みを済ませる。失敗した ID は仮アセットに戻る（例外は投げない） */
  preload(ids: readonly AssetId[]): Promise<void>;
  /** 1つ分のモデル。共有ジオメトリとマテリアルを使う */
  create(id: AssetId, opts?: { length?: number }): THREE.Object3D;
  /** 同じモデルを大量に置くためのインスタンス群（色ごとに InstancedMesh を1つ） */
  createInstanced(id: AssetId, count: number): InstancedModel;
}
export interface InstancedModel {
  readonly object: THREE.Group;
  setTransform(index: number, position: THREE.Vector3Like, rotationY?: number, scaleZ?: number): void;
  commit(): void; // instanceMatrix.needsUpdate = true
}
export function createModelFactory(deps: {
  manifest: Readonly<Partial<Record<AssetId, string>>>; // ID → glb の URL
  loadGltf: (url: string) => Promise<THREE.Object3D>;   // テストでは差し替える
  warn: (msg: string) => void;
}): ModelFactory;
```

```ts
// src/core/fixedStepper.ts
export interface StepResult { steps: number; alpha: number; accumulator: number }
/** 経過時間を固定ステップに分ける。maxFrameDt を超える経過時間は切り詰める（処理落ち時の暴走防止） */
export function advance(accumulator: number, frameDt: number, step: number, maxFrameDt: number): StepResult;

// src/core/loop.ts
export function startLoop(h: {
  step: number;
  update(dt: number): void;     // 固定ステップごと
  render(alpha: number): void;  // 毎フレーム。alpha は補間係数 0..1
}): { stop(): void };

// src/core/webglSupport.ts
export function isWebGL2Supported(createCanvas?: () => { getContext(id: 'webgl2'): unknown }): boolean;

// src/render/scene/renderSize.ts
export function computeRenderSize(cssWidth: number, cssHeight: number, devicePixelRatio: number, maxPixelRatio: number):
  { width: number; height: number; pixelRatio: number; aspect: number };
```

```ts
// scripts/trace/lib.ts
export interface ReqEntry { id: string; feature: string; methods: string[]; featureStatus: string }
export function parseRequirements(markdown: string, feature: string): ReqEntry[];
export function findReferencedIds(testSource: string): Set<string>;   // [REQ-XXX-NN] を拾う
export function findUntested(reqs: ReqEntry[], referenced: Set<string>): ReqEntry[]; // 検証が unit / e2e なのにテストがないもの
```

---

## 画面とレイアウト

### index.html
```html
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<body>
  <div id="app">                           <!-- canvas を入れる -->
    <div id="ui"></div>                    <!-- HUD など（007 以降）。セーフエリアの内側 -->
  </div>
  <div id="rotate-overlay">縦向きにしてください</div>
  <div id="unsupported" hidden>お使いのブラウザは WebGL2 に対応していません</div>
</body>
```

### ブラウザ操作の抑止（REQ-SETUP-10）
| 対象 | 対策 |
|---|---|
| スクロール、引っ張り更新 | `html, body { overflow: hidden; overscroll-behavior: none; position: fixed; inset: 0 }` |
| ダブルタップズーム、ピンチ（Android） | `touch-action: none`（`#app` と `body`） |
| ピンチ（iOS Safari は `user-scalable=no` を無視する） | `gesturestart`、`gesturechange`、`gestureend` を `preventDefault`（browserGuards.ts） |
| 長押しメニュー | `-webkit-touch-callout: none`、`contextmenu` を `preventDefault` |
| テキスト選択、タップ時のハイライト | `user-select: none`、`-webkit-tap-highlight-color: transparent` |
| 2本指などで発生する touchmove | `document` に `touchmove` を `{ passive: false }` で登録し、`preventDefault` |

### セーフエリア（REQ-SETUP-11）
`#ui` に `padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)` を指定する。canvas はセーフエリアを無視して全面に描く（背景は端まで見せる）。

### 表示領域と向き（REQ-SETUP-09、REQ-SETUP-12、REQ-SETUP-19）
```css
#app { position: fixed; inset: 0; }
/* PC など、タッチ主体でない端末で横長なら、縦長の領域を中央に置く（REQ-SETUP-19） */
@media (pointer: fine) and (min-aspect-ratio: 9/19.5) {
  #app { inset: 0 auto; left: 50%; transform: translateX(-50%); height: 100dvh; aspect-ratio: 9 / 19.5; }
}
/* タッチ主体の端末が横向きなら案内を出す（REQ-SETUP-12） */
#rotate-overlay { display: none; }
@media (pointer: coarse) and (orientation: landscape) { #rotate-overlay { display: flex; } }
```
- canvas の大きさは `#app` の大きさに合わせる。`ResizeObserver` で `#app` を監視し、変化したら `computeRenderSize` を使って `renderer.setSize`、`setPixelRatio`、`camera.aspect` を更新する。
- `pixelRatio = min(devicePixelRatio, tuning.render.maxPixelRatio)`。

### WebGL2 非対応（REQ-SETUP-13）
`main.ts` の最初に `isWebGL2Supported()` を呼ぶ。`false` なら `#unsupported` を表示して終了し、Three.js の初期化は行わない。
Three.js は r163 以降 WebGL1 をサポートしていないため、この判定は必須。

---

## 仮アセット

### データの分け方
| データ | 置き場所 | 使う層 | 理由 |
|---|---|---|---|
| ID、カテゴリ、当たり判定 | `src/config/assets.ts` | sim、render | sim が当たり判定に使う（005）。DOM や three に依存しない |
| 見た目（パーツ、寸法、色） | `src/render/models/placeholderSpecs.ts` | render | sim に見た目の情報を持ち込まない |

**正は assets.md。** 2つのコードファイルの値は assets.md の表と一致させる（テストで検証する）。

### メッシュの生成（REQ-SETUP-15）
- パーツごとにジオメトリを作り、`position` と `rotation` を適用する。そのあと **同じ色のパーツを `mergeGeometries` で1つにまとめる**。アセット1つあたりのドローコールは、使っている色の数だけになる。
- 原点は底面の中心、前方は −Z。ジオメトリを作る段階で Y 方向にずらし、底面を y=0 に置く。
- マテリアルは `MeshToonMaterial` を使う。3段階のグラデーションマップで、ローポリ・トゥーン調（D2）にする。色と発光の組み合わせごとにキャッシュして共有する。
- `variableLength` のアセット（ブロック塀、生け垣）は、長さ 1m で作り、配置時に Z 方向に拡大する。
- 未定義の ID（型上は起こらないが、外部データから来た場合）には、マゼンタ（`0xff00ff`）の 1m 角の箱を返す。開発ビルドでは `console.warn` を出す。

### glTF への差し替え（REQ-SETUP-16）
- ブラウザからは `public/` のファイル一覧を取得できない。そこで **Vite のプラグインでモデル一覧（manifest）を作る**。
  - `vite.config.ts` に小さなプラグインを書き、`virtual:model-manifest` という仮想モジュールを提供する。
  - ビルド時と開発サーバー起動時に `public/assets/models/*.glb` を列挙し、ファイル名がアセットIDと一致するものだけを `{ [id]: '/assets/models/<id>.glb' }` として出力する。
  - 開発中にファイルが増減したら、仮想モジュールを無効化してページを再読み込みする。
- `ModelFactory.preload` は、manifest にある ID だけ glTF を読み込む。読み込みに失敗したら警告を出し、その ID は仮アセットを使う。
- glTF はスケールを変更せず、そのまま使う（原点・向き・単位の規約は assets.md）。ただし **長さ可変のアセット**（塀・生け垣・電線）は例外で、次のように揃える（2026-12-04 追加）。
  - 長さ方向は Z にする。モデルの X 方向の大きさが Z 方向より大きければ、長さ方向が X で作られたとみなし、Y 軸まわりに 90 度回す。
  - 回したあとの Z 方向の大きさを **部品の長さ**（`moduleLength(id)`）とし、Z を部品の長さで割って長さ 1 にし、Z の中心を 0 にそろえる。これで仮アセットと同じく「Z の拡大率 = 長さ（m）」で置ける。
  - 仮アセットの部品の長さは 1。
- `createInstanced` では、glTF の各メッシュのワールド変換をジオメトリに焼き込み、メッシュごとに InstancedMesh を作る。
- 圧縮形式（Draco／Meshopt）への対応は 009 で行う。

---

## デモシーン（REQ-SETUP-17）

### 構成
| 要素 | 配置 |
|---|---|
| 空、フォグ | 背景色とフォグの色をそろえる（雪の昼。product.md O1 は未決なので仮） |
| ライト | `HemisphereLight`（空の色と地面の色）＋ `DirectionalLight`（斜め上から）。**影は使わない** |
| 雪の地面、道路 | Z 方向に十分長い平面。動かさない |
| 景色のタイル | 長さ `demo.tileLength` の区間に住宅街のオブジェクトを並べた `Group`。これを手前に流す |
| ソリ | 原点に固定。`player.sled`、`player.rider`、`player.jet` を組み合わせ、真下に丸い影（半透明の円）を置く |
| カメラ | `demo.cameraOffset` の位置から `demo.lookAt` を見る。003 で追従カメラに置き換える |

### タイルの中身（1枚、両側）
- 道路の両端に、ブロック塀と生け垣を交互に置く（塀は長さを変えられるアセット）。
- 塀の外側に、一軒家とアパートを 10〜12m 間隔で置く。色違いは、タイルごとに決まった順番で選ぶ。
- 道路の端に電柱を 30m 間隔で置き、電柱の間に電線を張る。
- 自販機を1台、道路側にはみ出させて置く。
- タイルの終わりに「止まれ」の路面標示とカーブミラーを置き、交差点らしく見せる。
- 同じアセットはタイルをまたいで `createInstanced` でまとめる。

### 流し方
- ループの update ごとに `offset = (offset + demo.scrollSpeed × dt) mod tileLength` を計算する。
- タイルを `N = ceil((fogFar + behind) / tileLength) + 1` 枚用意し、`i` 枚目を `z = offset − i × tileLength` に置く。カメラの後方から、フォグで見えなくなる距離までを途切れずに覆う。
- オブジェクトは作り直さず、位置だけを変える（ガベージを出さない）。

### 起動完了の目印
最初のフレームを描画したら `document.body.dataset.ready = 'true'` を設定する。E2E テストはこれを待つ。本番ビルドにも残す（1行で、副作用もない）。

---

## ゲームループ
- `startLoop` は `requestAnimationFrame` で回す。フレームごとに経過時間を `fixedStepper.advance` に渡し、返ってきた回数だけ `update(step)` を呼び、最後に `render(alpha)` を呼ぶ。
- `step = 1/60` 秒。1フレームの経過時間は `maxFrameDt = 0.25` 秒で切り詰める。
- `document.visibilityState === 'hidden'` の間はループを止め、再開時に経過時間を 0 から数え直す。
- このループは 002 以降の sim でもそのまま使う。

---

## 開発用ツール（REQ-SETUP-18）
```ts
// main.ts
if (import.meta.env.DEV) {
  const { installDebug } = await import('./debug/index.ts');
  installDebug({ renderer, tuning });
}
```
- `import.meta.env.DEV` は本番ビルドで `false` に置き換わる。そのため分岐の中身と、動的 import の先（lil-gui を含む）は、本番のバンドルから除かれる。
- FPS 表示は自前の小さな DOM 表示にする（stats.js は使わない）。0.5 秒ごとに、FPS と `renderer.info.render.calls` を表示する。
- lil-gui は `tuning` オブジェクトを直接書き換える。実機で決めた値は、design.md の表と `tuning.ts` に手で反映する。
- 確認方法：`npm run build` のあと、`dist/` に文字列 `lil-gui` が含まれないことを確かめる。

---

## トレーサビリティのスクリプト（REQ-SETUP-07）
- `node scripts/trace.ts` で実行する（Node の型除去を使い、ビルドは不要）。
- 処理の流れ
  1. `specs/features/*/requirements.md` を読み、フロントマターの `status` と、見出し `REQ-…`／`NFR-…` の直後にある `- 検証:` の行を集める。
  2. `tests/**/*.test.ts` と `tests/e2e/**/*.spec.ts` から、`[REQ-XXX-NN]` の形の ID を集める。
  3. 検証方法に `unit` か `e2e` を含むのに、テストから参照されていない ID を、機能ごとに一覧表示する。
- 終了コード：通常は常に 0（報告だけ）。`--strict` を付けると、**requirements の status が `implemented` の機能** に未テストの ID があったときだけ 1 を返す。実装前の機能で CI が落ちないようにするため。

---

## 品質チェック

### package.json の scripts
| スクリプト | コマンド |
|---|---|
| `dev` | `vite`（`server.host: true` で LAN に公開） |
| `build` | `vite build` |
| `preview` | `vite preview --port 4173 --strictPort` |
| `typecheck` | `tsc -p tsconfig.json && tsc -p tsconfig.sim.json` |
| `lint` | `eslint . && prettier --check .` |
| `format` | `prettier --write .` |
| `test` | `vitest run` |
| `test:e2e` | `playwright test` |
| `trace` | `node scripts/trace.ts` |
| `check` | `npm run typecheck && npm run lint && npm run test && npm run build`（品質ゲートをまとめて実行） |
| `deploy` | `npm run build && wrangler deploy` |

### ESLint（REQ-SETUP-04）
- `@eslint/js` の recommended、`typescript-eslint` の recommended（型情報を使わない版。速さを優先）、`eslint-config-prettier` を使う。
- `src/sim/**` に対して、次を設定する。
  - `no-restricted-imports`：`three`、`three/*`、パターン `**/render/**`、`**/ui/**`、`**/audio/**`、`**/input/**`、`**/core/**`、`**/debug/**` を禁止する
  - `no-restricted-globals`：`window`、`document`、`navigator`、`requestAnimationFrame`、`performance`、`localStorage` を禁止する
- `tsconfig.sim.json` で DOM の型を外す。型と lint の二重で守る。
- `prettier --check` の対象からは、`*.md`（仕様書の表が整形で崩れるのを防ぐ）、`dist`、lock ファイルを除く。

### Playwright（REQ-SETUP-06）
| プロジェクト | ビューポート | 設定 |
|---|---|---|
| `mobile-portrait` | 390×844 | `isMobile: true`、`hasTouch: true`、`deviceScaleFactor: 3` |
| `mobile-landscape` | 844×390 | 同上（横向きの案内の検証用） |
| `desktop-wide` | 1280×800 | 通常（REQ-SETUP-19 の検証用） |

- `webServer` は `npm run build && npm run preview`。**ビルド成果物に対してテストする**（REQ-SETUP-02 の検証を兼ねる）。
- ヘッドレス Chromium で WebGL を使うため、`--use-angle=swiftshader` と `--enable-unsafe-swiftshader` を付ける。
- 環境変数 `PW_CHROMIUM_PATH` があれば、それを `executablePath` に使う。ブラウザがあらかじめ用意された環境向け。
- コンソールエラーは、`page.on('console')` の `error` と `page.on('pageerror')` を集め、0件であることを確かめる。

### Vitest
- 環境は `node`。three のジオメトリやメッシュの生成は WebGL なしで動くので、仮アセットのテストもそのまま書ける。
- `tests/unit/` は `src/` と同じ構成にする。

---

## デプロイ（REQ-SETUP-08）
```jsonc
// wrangler.jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "suraidaaaa",
  "compatibility_date": "2026-12-01",
  "assets": {
    "directory": "./dist",
    "not_found_handling": "single-page-application"
  }
}
```
```
# public/_headers —— ビルドされたファイル名にはハッシュが付くので、長期間キャッシュする
/assets/*
  Cache-Control: public, max-age=31536000, immutable
```
- `index.html` にはヘッダーを付けない（既定のまま。毎回、新しい版を確かめる）。
- 注意：`public/assets/models/*.glb` も `/assets/` の下に入るが、こちらはファイル名にハッシュが付かない。本番アセットを入れる段階（009）で、パスを分けるか、ハッシュを付けるかを決める。それまでは glb を置かない。
- 初回の `wrangler deploy` には Cloudflare へのログイン（`wrangler login`）が必要。デプロイは人間の指示があるときだけ行う（AGENTS.md）。

---

## 調整値（tuning）
`src/config/tuning.ts` に置く。実機で調整したら、この表も同時に更新する。

| キー | 初期値 | 単位 | 範囲 | 説明 |
|---|---|---|---|---|
| `render.maxPixelRatio` | 2 | 倍 | 1–3 | devicePixelRatio の上限 |
| `render.antialias` | true | — | — | MSAA。重ければ 009 で見直す |
| `render.fov` | 60 | 度 | 45–90 | 縦の視野角。003 で速度に応じて変える |
| `render.near` / `render.far` | 0.1 / 150 | m | — | カメラの描画範囲 |
| `layout.desktopAspect` | 9/19.5 | — | — | PC で縦長表示にするときの縦横比（REQ-SETUP-19） |
| `demo.scrollSpeed` | 20 | m/s | 0–80 | 景色を流す速さ（時速 72km） |
| `demo.tileLength` | 60 | m | 30–120 | 景色のタイル1枚の長さ |
| `demo.roadWidth` | 6 | m | 4–10 | デモ用の道幅。本来の値は 002 の design で決める |
| `demo.cameraOffset` | [0, 3.5, 7] | m | — | ソリから見たカメラの位置。003 で置き換える |
| `demo.lookAt` | [0, 1, −10] | m | — | カメラの注視点 |
| `demo.fogNear` / `demo.fogFar` | 30 / 110 | m | — | フォグの範囲 |

---

## リスクと対策
| リスク | 対策 |
|---|---|
| ヘッドレス Chromium で WebGL が動かず、E2E が落ちる | SwiftShader を有効にする起動オプションを付ける。WebGL2 が使えない場合はテストを失敗させ、原因が分かるメッセージを出す |
| iOS Safari が `user-scalable=no` を無視し、ピンチで拡大される | `gesture*` イベントを抑止する。実機で確認する（手動検証の項目） |
| TypeScript 7 と typescript-eslint の非互換 | TypeScript を `~6.0` に固定する。typescript-eslint が 7 に対応したら、ADR なしで上げてよい |
| three のマイナー版更新で API が壊れる | `~0.187.0` で固定し、上げるときは別のタスクとして扱う |
| デモシーンのドローコールが予算（100）を超える | 色ごとにジオメトリをまとめ、繰り返し置くアセットはインスタンス化する。デバッグ表示で確認する |
| `scripts/*.ts` を実行する Node が古い | `engines` で 22.18 以上を指定し、`.nvmrc` を置く |

---

## テスト方針
| REQ | 種類 | テスト内容 |
|---|---|---|
| REQ-SETUP-01 | manual | `npm run dev` で表示された LAN のアドレスを、スマホで開ける |
| REQ-SETUP-02 | e2e | ビルド成果物を配信してテストが通る（smoke.spec.ts が兼ねる） |
| REQ-SETUP-03 | manual | `npm run typecheck` が通る。sim で `document` を使うと失敗する |
| REQ-SETUP-04 | unit | ESLint の Node API（`lintText`）で、`src/sim/` を想定した違反コードにエラーが出ることを確かめる |
| REQ-SETUP-05 | manual | `npm run test` が動く |
| REQ-SETUP-06 | e2e | 390×844 で canvas が表示され、`data-ready` が立ち、コンソールエラーがない |
| REQ-SETUP-07 | unit | `parseRequirements`、`findReferencedIds`、`findUntested` に、サンプルの Markdown とテストコードを渡して確かめる |
| REQ-SETUP-08 | manual | 本番 URL を実機で開く |
| REQ-SETUP-09 | unit, e2e | `computeRenderSize` の上限処理（unit）。ビューポートを変えると canvas の大きさが追従する（e2e） |
| REQ-SETUP-10 | manual | iOS Safari と Android Chrome で、スクロール、ピンチ、ダブルタップ、長押しができない |
| REQ-SETUP-11 | manual | ノッチのある iPhone で `#ui` がセーフエリアの内側にある |
| REQ-SETUP-12 | e2e | `mobile-landscape` で `#rotate-overlay` が表示され、`mobile-portrait` と `desktop-wide` では表示されない |
| REQ-SETUP-13 | unit | 偽の canvas（`getContext` が null を返す／例外を投げる／オブジェクトを返す）で判定結果を確かめる |
| REQ-SETUP-14 | unit | `ASSET_IDS` と、assets.md の表の1列目にある ID の集合が一致する |
| REQ-SETUP-15 | unit | すべての ID でメッシュが返る。主な障害物と取得物について、バウンディングボックスの寸法が assets.md の値と一致する（許容誤差 1cm）。未定義の ID ではマゼンタの箱が返る |
| REQ-SETUP-16 | unit | 偽の `loadGltf` を渡し、manifest にある ID は glTF、ない ID は仮アセット、読み込みに失敗した ID は仮アセットと警告になることを確かめる |
| REQ-SETUP-17 | e2e, manual | `data-ready` が立つ（e2e）。見た目は実機で確認する |
| REQ-SETUP-18 | manual | 開発ビルドで FPS と lil-gui が出る。本番の `dist/` に `lil-gui` が含まれない |
| NFR-SETUP-01 | manual | `vite build` の出力で、gzip 後の合計が 1MB 以下 |
| NFR-SETUP-02 | manual | 実機のデバッグ表示で 60fps、ドローコール 100 以下 |
| REQ-SETUP-19 | e2e | `desktop-wide` で `#app` の縦横比が 9:19.5 になり、中央に置かれる |

---

## 実装時の補足（2026-12-04）
実装の中で決めた細部。要件や全体の方針は変えていない。

| 項目 | 内容 |
|---|---|
| `#ui` の位置 | `#app` の **中** に置いた。PC の縦長表示（REQ-SETUP-19）のときも、HUD がゲーム領域に重なるようにするため |
| `InstancedModel` | `count` と `setTint(index, color)` を追加した。一軒家の色違い（assets.md）をインスタンスごとの色合いで出すため。最初の `setTint` で全インスタンスを白に初期化する（three の instanceColor は 0＝黒で作られるため） |
| `ModelFactory.create` | 引数を `string` にした。外部データから来た未知の ID でもマゼンタの箱を返せるようにするため。`isGltf(id)` を追加した（テストとデバッグ用） |
| `startLoop` | `maxFrameDt` を省略可能な引数にした（既定 0.25 秒） |
| lint の対象 | sim の制約（import とグローバル）を `src/config/**` にも適用した。config は sim から使われるため |
| ビルド | three 本体が 600kB 前後（gzip 後 160kB 程度）になるため、`build.chunkSizeWarningLimit` を 800 にした |
| trace | `--strict` の判定を `strictFailures()` として分け、テスト可能にした |
| 軽トラ | 運転席の箱を帯よりわずかに小さくした（ちらつき対策）。外寸は assets.md のまま |
| `ModelFactory.moduleLength(id)` | 2026-12-04 追加。長さ可変の glTF の部品の長さ（上の「glTF への差し替え」）。本番の塀（`env.block-wall.glb`）が長さ方向 X・長さ 4m で作られていて、Z 方向に引き伸ばすと道にはみ出したため |
| assets.md | 表に寸法がなかったもの（ゴールゲート、加速パネルの判定、塀・生け垣・電線の向き、道路と地面の平面）を追記した |

## 却下した案
| 案 | 却下した理由 |
|---|---|
| glb を `src/assets/` に置き、`import.meta.glob` で一覧を作る | ファイル名にハッシュが付く利点はあるが、要件と assets.md で決めたパス（`public/assets/models/`）と変わってしまう。009 でキャッシュ戦略と合わせて再検討する |
| Vitest のブラウザモードで描画まで単体テストする | 重く、環境の準備も増える。描画の確認は E2E と実機に任せる |
| stats.js を使う | 必要なのは FPS とドローコール数だけなので、自前で数十行で書ける |
| Biome（ESLint と Prettier の代わり） | tech.md で ESLint と Prettier に決めている。`no-restricted-imports` のパターン指定も ESLint のほうが柔軟 |
| TypeScript 7（ネイティブ版） | typescript-eslint が未対応 |
| デモシーンでもチャンク方式のステージ生成を作る | 004 の範囲。001 では固定の並びを繰り返すだけにする |
