---
status: approved
updated: 2026-12-04
---

# 構成・命名規約

## リポジトリ構成
```
/
├─ AGENTS.md                # 全エージェント共通の開発ルール（正本）
├─ CLAUDE.md                # AGENTS.md を読み込むだけ（Antigravity は AGENTS.md を直接読む）
├─ specs/                   # 仕様（→ specs/README.md）
├─ index.html
├─ src/
│  ├─ main.ts               # エントリポイント。各モジュールを組み立てる
│  ├─ config/
│  │  ├─ tuning.ts          # 調整値（design.md の表と一致させる）
│  │  └─ assets.ts          # アセットID、カテゴリ、当たり判定（assets.md と一致させる。sim からも使う）
│  ├─ core/                 # ゲームループ、固定ステップ、状態遷移、時間（スロー対応）
│  ├─ input/                # Pointer Eventsを抽象的な入力（ステア量、フリック）に変換する
│  ├─ sim/                  # ★ 純粋ロジック。Three.jsとDOMに依存しない
│  │  ├─ sled/              #   ソリの運動
│  │  ├─ stage/             #   ステージ生成、チャンク、シード付き乱数
│  │  ├─ collision/         #   当たり判定
│  │  └─ scoring/           #   スコア、コンボ、ランク
│  ├─ render/               # Three.jsによる描画
│  │  ├─ scene/             #   シーン、ライト、フォグ
│  │  ├─ camera/            #   追従カメラ
│  │  ├─ models/            #   アセットID → メッシュのファクトリ（仮アセット／glTF）
│  │  └─ fx/                #   パーティクル、集中線、シェイク
│  ├─ audio/                # Web Audio
│  ├─ ui/                   # DOMのHUDと画面（タイトル、リザルト）
│  ├─ debug/                # lil-gui、FPS表示（開発ビルドのみ）
│  └─ data/
│     └─ stages/            # ステージ定義のJSON
├─ public/
│  └─ assets/               # glb、音声、フォント
├─ tests/
│  ├─ unit/                 # Vitest（src/ と同じ構成で置く）
│  └─ e2e/                  # Playwright
├─ scripts/                 # 開発用スクリプト（トレーサビリティの確認など）
├─ worker/                  # （将来）Workers API
├─ wrangler.jsonc
├─ vite.config.ts
└─ package.json
```

## 依存の方向
```
main ──▶ core ──▶ sim ◀── render
           │       ▲        ▲
           ▼       │        │
         input    config ◀──┘
```
- `sim/` から import してよいのは `sim/` と `config/` だけ（`three` とDOM APIは禁止）。
- `render/`、`audio/`、`ui/` は、simの状態を **読むだけ** にする。simの状態を書き換えない。
- simから外部への通知（衝突、ニアミスなど）は、イベント列として出力する。render、audio、uiがそれを購読する。
- 上記の制約は、001でESLintのルール（`no-restricted-imports`）として強制する。

## 命名
| 対象 | 規則 | 例 |
|---|---|---|
| クラスを1つexportするファイル | PascalCase | `FollowCamera.ts` |
| 関数や定数を複数exportするファイル | camelCase | `seededRandom.ts` |
| ディレクトリ | kebab-case（1語推奨） | `sim/sled/` |
| 型、インターフェース | PascalCase | `SledState` |
| 定数 | UPPER_SNAKE_CASE | `ROAD_HALF_WIDTH` |
| テストファイル | `<対象>.test.ts` | `sledPhysics.test.ts` |

## 単位と座標系
- 長さはメートル、時間は秒、角度はラジアン（UIに出すときだけ度にする）。
- 右手系で、**前進方向は −Z**、右は +X、上は +Y。
- 内部の速度はm/sで持ち、表示するときだけkm/hに換算する。

## 言語
- 仕様書、コメント、コミットメッセージの本文は日本語でよい。
- コードの識別子は英語にする。
- 仕様書の見出しの用語は [glossary.md](glossary.md) に合わせる。
