---
status: approved
updated: 2026-12-04
---

# 技術方針

## スタック
| 用途 | 採用 | 備考 |
|---|---|---|
| 言語 | TypeScript（strict） | — |
| 3D描画 | Three.js | ADR [0001](../decisions/0001-use-threejs.md) |
| ビルド | Vite | 静的ファイルを出力する |
| 物理・当たり判定 | 自前実装（AABB／球） | 物理エンジンは使わない |
| UI | HTML/CSSオーバーレイ | 3Dの上にDOMを重ねる |
| 音 | Web Audio API | 必要に応じてhowler.js |
| 単体テスト | Vitest | `sim/` の純粋ロジックが主な対象 |
| E2Eテスト | Playwright | スマホの縦画面サイズで動かす |
| 調整用UI | lil-gui | 開発ビルドでのみ有効にする |
| Lint／整形 | ESLint、Prettier | — |
| 配信 | Cloudflare Workers（Static Assets） | ADR [0002](../decisions/0002-cloudflare-workers-static-assets.md) |
| パッケージ管理 | npm | — |

## アーキテクチャ原則
- **シミュレーションと描画を分離する**（ADR [0003](../decisions/0003-separate-sim-from-render.md)）
  - `src/sim/` はThree.jsやDOMに依存しない純粋なロジック。決定的（シードと入力が同じなら結果も同じ）で、単体テストできる。
  - `src/render/` は、simの状態を読んで描画するだけ。
- **固定タイムステップ**：simは60Hzの固定ステップで更新する。描画は補間する。
- **調整値は1か所にまとめる**：`src/config/tuning.ts`。値は各機能の design.md の表と一致させる。
- **見た目と当たり判定を分ける**：プリミティブからglTFへ差し替えても、当たり判定は変わらないようにする。

## 性能予算
| 項目 | 目標 |
|---|---|
| フレームレート | ミドルレンジのAndroidとiPhone 12以降で **60fps**（最低でも安定した30fps） |
| 初回ダウンロード | **3MB以下**（gzip後、音声を含む） |
| 起動からタイトル表示まで | 4G回線で3秒以内 |
| draw call | 1フレームあたり100以下を目安にする |
| devicePixelRatio | 上限は2。負荷に応じて動的に下げる |

## 対応ブラウザ
- iOS Safari 16以降
- Android Chrome 最新版から2つ前まで
- PCのChrome、Edge、Safari、Firefox（最新版。動作確認のみ）
- WebGL2を必須とする。非対応の環境ではメッセージを表示する。

## モバイル対応の必須事項
- `touch-action: none`、`overscroll-behavior: none` でスクロールと引っ張り更新を止める
- 入力はPointer Eventsに統一する
- セーフエリア（`env(safe-area-inset-*)`）に対応する
- 横向きでは「縦にしてね」のオーバーレイを出す
- `visibilitychange` で自動的に一時停止する
- 音は最初のユーザー操作で有効にする（iOSの制約）

## 品質ゲート（マージ前に必須）
1. `npm run typecheck`
2. `npm run lint`
3. `npm run test`
4. `npm run build`

正確なコマンドは001で確定し、[AGENTS.md](../../AGENTS.md) に書く。
