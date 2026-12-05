# AGENTS.md

このリポジトリで作業する **すべての AI エージェント**（Claude Code、Antigravity など）と人間の開発者に向けた共通ルール。
ツール固有の設定ファイル（CLAUDE.md など）は、このファイルを参照するだけにする。**ルールはここにだけ書く。**

---

## プロジェクト概要
ジェットエンジン付きのソリで日本の住宅街を駆け抜ける、スマホ縦画面向けのWeb 3Dゲーム。
Three.js、TypeScript、Viteで作り、Cloudflare Workers（Static Assets）で配信する。

## 開発方式：仕様駆動
**仕様が正。コードは仕様の実装にすぎない。** 詳細は [specs/README.md](specs/README.md)。

作業を始める前に、必ず次を読むこと。
1. [specs/steering/](specs/steering/)：プロダクト、技術、構成、アセット、用語の方針
2. [specs/roadmap.md](specs/roadmap.md)：マイルストーンと機能の依存関係
3. 対象機能の `specs/features/NNN-*/` にある requirements.md、design.md、tasks.md

### 守るルール
- **status が `approved` になっていない仕様の段階は、実装に進まない。** requirements が approved になってから design を書き、design が approved になってから tasks と実装に進む。
- **`approved` にできるのは人間（プロジェクトオーナー）だけ。** エージェントは `draft` まで書き、レビューを依頼する。自分で承認しない。
- **仕様を変えるときは、先に仕様を更新する。** 実装中に仕様の誤りや不足を見つけたら、コードを直す前に仕様を直し、人間に確認する。
- tasks.md の各タスクには、対応する REQ ID を書く。完了したら `[x]` にする。
- テスト名には REQ ID を入れる：`it('[REQ-SLED-07] 道幅の端で止まる', ...)`
- 調整値は `src/config/tuning.ts` だけに置く。値を変えたら、design.md の調整値表も同時に更新する。
- 用語は [glossary.md](specs/steering/glossary.md) に合わせる。
- 全体方針や技術選定を変えるときは、`specs/decisions/` に ADR を追加し、人間の承認を得る。

---

## 複数エージェントでの並行作業

### 作業単位
作業は **1機能の1段階** を単位にする。
- requirements を書く
- design を書く
- tasks.md の **タスク1つ、または連続する数個**を実装する

1つの作業単位を担当するのは、1つのエージェントだけ。

### 着手の宣言（ロック）
着手する前に、担当を書いて **コミットし、push する**。push できたら着手してよい。

| 対象 | 書く場所 | 書き方 |
|---|---|---|
| requirements / design / tasks の執筆 | そのファイルのフロントマター | `owner: <エージェント名>@<ブランチ名>` |
| 実装タスク | tasks.md のタスク行 | `- [ ] T-SLED-03 … (REQ-SLED-04) — 🔒 <エージェント名>@<ブランチ名>` |

- すでに他の担当が書かれている作業には手を出さない。
- push が競合したら、最新を取り込んでから担当の有無を確かめ直す。
- 作業を終えたら担当表記を消す。中断するときは、次の「引き継ぎ」を書いてから消す。

### 並行してよい機能
[roadmap.md](specs/roadmap.md) の依存関係図で、**前提の機能が `implemented`（実装は前提の design が `approved`）になっていれば** 並行して進めてよい。
- 例：001 の完了後、002 と 004 の要件・設計は並行できる。
- 例：003 の実装は、002 の design が approved になるまで始めない。

### ブランチ（ADR 0004）
**本番ブランチは `claude/gallant-davinci-larg6o`**（リポジトリのデフォルトブランチ。`main` はない）。
Cloudflare Workers Builds とつながっていて、**このブランチへの push はそのまま本番にデプロイされる。**
以下、このファイルで「本番ブランチ」と書いたらこのブランチを指す。

| エージェント | 作業するブランチ | 本番への反映 |
|---|---|---|
| Claude Code | 本番ブランチで直接作業する | 完了の定義を満たしてから push する（push が本番デプロイになる） |
| Antigravity（Gemini） | 本番ブランチから切った別ブランチ `antigravity/<NNN>-<内容>`（例：`antigravity/002-flick-detection`） | 本番ブランチへのプルリクエストを作り、人間がマージする。本番ブランチへ直接 push しない |
| 人間 | 自由 | — |

- 1つのブランチ（Antigravity の作業ブランチ）では1つの作業単位だけを扱う。複数の機能を混ぜない。
- Antigravity は、作業中はこまめに本番ブランチを取り込む。
- 他人のブランチの履歴を書き換えない。本番ブランチは誰も force push しない。
- 品質ゲートが通らない状態で、本番ブランチに push しない（壊れたまま公開される）。担当の宣言だけのコミットは、コードを変えないので push してよい。

### 衝突しやすい共有ファイル
| ファイル | ルール |
|---|---|
| `specs/README.md` の機能ステータス一覧 | 自分の機能の行だけを、status を変えるときに更新する |
| `specs/steering/*` | エージェントは原則変更しない。変更が必要なら、人間に提案して承認を得る（Antigravity はプルリクエストで提案する。glossary.md への用語の **追加** だけは可） |
| `src/config/tuning.ts` | 機能ごとのセクション（`sled`、`camera` など）に分けて書く。他の機能のセクションは変更しない |
| `package.json`、lockファイル | 依存を追加するときは、プルリクエストの説明（Claude Code はコミットメッセージ）に理由を書く。lockファイルの競合は再生成で解決する |
| `specs/steering/assets.md` | 仮アセットの追加は可。既存の寸法や当たり判定の変更は、関係する機能の担当と人間に確認する |

### 引き継ぎ
作業を中断するとき、または他のエージェントに渡すときは、tasks.md 末尾の「作業ログ」に追記する。
```markdown
### 2026-12-05 <エージェント名>@<ブランチ名>
- 完了: T-SLED-01, T-SLED-02
- 途中: T-SLED-03（フリック判定のテストが1件失敗中。tests/unit/sim/sled/flick.test.ts）
- 次にやること: しきい値の単位を px/s から 画面幅/秒 に揃える
- 気づいた仕様の問題: REQ-SLED-13 の「打ち切り」の定義があいまい（人間に確認中）
```

### 完了の定義
次をすべて満たしたら、本番に出してよい（Claude Code は本番ブランチに push、Antigravity はプルリクエストを出す）。
1. 品質ゲート（typecheck、lint、test、build）がすべて通る
2. 実装したタスクが `[x]` になっていて、担当表記を消してある
3. 追加・変更したテストの名前に REQ ID が入っている
4. 仕様とコードが食い違っていない（調整値表と `tuning.ts` の値も一致している）
5. 対応する機能番号、タスクID、REQ ID、手動検証が必要な項目を書いてある（Antigravity はプルリクエストの説明に、Claude Code はコミットメッセージと tasks.md の作業ログに）
6. 影響範囲が大きい変更では `npm run test:e2e` も通る（下の「E2E を回すとき」）

---

## アーキテクチャの要点
- `src/sim/` は純粋なロジックにする。`three` や DOM、`render/`・`ui/`・`audio/` を import しない（ADR 0003）。
- sim は 60Hz の固定ステップで動かす。同じシードと同じ入力からは同じ結果が出るようにする。
- 見た目はアセットIDで参照する。当面は仮アセット（プリミティブ）を使う（[assets.md](specs/steering/assets.md)）。
- 衝突しても減速するだけ。操作は奪わない（product.md D4）。

## コマンド
初回は `npm install` を実行する。Node.js は `.nvmrc`（24）を推奨、最低 22.18。

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー。LAN 内の実機から `Network:` のアドレスで開ける。FPS 表示と lil-gui（調整値パネル）付き |
| `npm run typecheck` | 型チェック（全体と、DOM の型を外した sim 用の2回） |
| `npm run lint` | ESLint と Prettier のチェック（`npm run format` で整形） |
| `npm run test` | 単体テスト（Vitest。`npm run test:watch` で監視モード） |
| `npm run test:e2e` | E2E テスト（Playwright）。ビルドしてから、スマホ縦・スマホ横・PC の3種類の画面で確認する |
| `npm run trace` | テストから参照されていない REQ ID を一覧表示する（`-- --strict` で implemented の機能に漏れがあれば失敗） |
| `npm run build` | 本番ビルド（`dist/`） |
| `npm run check` | 品質ゲート（typecheck、lint、test、build）をまとめて実行する |
| `npm run deploy` | ビルドして Cloudflare Workers に手元からデプロイする。**通常は使わない**（本番ブランチへの push で自動デプロイされる。ADR 0004）。人間の指示があるときだけ実行する。初回は `npx wrangler login` が必要 |

E2E テストの準備
- 通常の環境：初回に `npx playwright install chromium` を実行する。
- ブラウザがあらかじめ入っている環境（クラウドのエージェント環境など）：環境変数 `PW_CHROMIUM_PATH` にその Chromium の実行ファイルを指定する（例：`PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e`）。

本番ブランチへの push・マージ前の品質ゲート：`npm run check` が通ること。

E2E を回すとき（時間がかかるので毎回は回さない）
- 回す：起動や読み込みの流れ、画面の遷移、HUD・ワイプなどの画面の配置、入力の扱い、描画の仕組み（レンダラー、シェーダー、後処理）、音の鳴らし方など、E2E が確かめている動きに関わる変更
- 回さなくてよい：アセットの差し替えや軽量化、調整値の変更、コースのデータ、sim の中だけの変更、仕様書だけの変更など、影響が狭い変更
- 迷ったら回す

## 言語
- 仕様書、コメント、コミットメッセージは日本語でよい。コードの識別子は英語にする。
