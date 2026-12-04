# CLAUDE.md

ジェットエンジン付きのソリで日本の住宅街を駆け抜ける、スマホ縦画面向けのWeb 3Dゲーム。
Three.js、TypeScript、Viteで作り、Cloudflare Workers（Static Assets）で配信する。

## 開発方式：仕様駆動
**仕様が正。コードは仕様の実装にすぎない。** 詳細は [specs/README.md](specs/README.md)。

作業を始める前に、必ず次を読むこと。
1. [specs/steering/](specs/steering/)：プロダクト、技術、構成、アセット、用語の方針
2. 対象機能の `specs/features/NNN-*/` にある requirements.md、design.md、tasks.md

守るルール
- **status が `approved` になっていない仕様の段階は、実装に進まない。** requirements が approved になってから design を書き、design が approved になってから tasks と実装に進む。
- **仕様を変えるときは、先に仕様を更新する。** 実装中に仕様の誤りや不足を見つけたら、コードを直す前に仕様を直し、ユーザーに確認する。
- tasks.md の各タスクには、対応する REQ ID を書く。完了したら `[x]` にする。
- テスト名には REQ ID を入れる：`it('[REQ-SLED-07] 道幅の端で止まる', ...)`
- 調整値は `src/config/tuning.ts` だけに置く。値を変えたら、design.md の調整値表も同時に更新する。
- 用語は [glossary.md](specs/steering/glossary.md) に合わせる。
- 全体方針や技術選定を変えるときは、`specs/decisions/` に ADR を追加する。

## アーキテクチャの要点
- `src/sim/` は純粋なロジックにする。`three` や DOM、`render/`・`ui/`・`audio/` を import しない（ADR 0003）。
- sim は 60Hz の固定ステップで動かす。同じシードと同じ入力からは同じ結果が出るようにする。
- 見た目はアセットIDで参照する。当面は仮アセット（プリミティブ）を使う（[assets.md](specs/steering/assets.md)）。
- 衝突しても減速するだけ。操作は奪わない（product.md D4）。

## コマンド
001-project-setup の実装時に確定する。予定は次のとおり。

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー（LAN内の実機からアクセスできる） |
| `npm run typecheck` | 型チェック |
| `npm run lint` | ESLint と Prettier |
| `npm run test` | 単体テスト（Vitest） |
| `npm run test:e2e` | E2Eテスト（Playwright、スマホ縦画面） |
| `npm run trace` | テストのない REQ ID を一覧表示する |
| `npm run build` | 本番ビルド（`dist/`） |
| `npm run deploy` | ビルドして Cloudflare Workers にデプロイする |

マージ前の品質ゲート：typecheck、lint、test、build がすべて通ること。

## 言語
- 仕様書、コメント、コミットメッセージは日本語でよい。コードの識別子は英語にする。
