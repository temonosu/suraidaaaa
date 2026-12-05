# specs — 仕様書

このプロジェクトは **仕様駆動開発（Spec-Driven Development）** で進める。
複数のエージェントが並行して作業するときのルール（担当の宣言、ブランチ、引き継ぎ）は [AGENTS.md](../AGENTS.md) にある。本番ブランチとデプロイの流れは [ADR 0004](decisions/0004-branch-and-deploy-flow.md)。
コードより先に仕様を書き、仕様に合意してから実装する。仕様が「正」であり、コードは仕様の実装にすぎない。

---

## ディレクトリ構成

```
specs/
├─ README.md          # このファイル。ルールと機能ステータス一覧
├─ roadmap.md         # マイルストーンと機能の対応
├─ steering/          # 全機能に共通する方針（めったに変えない）
│  ├─ product.md      #   何を作るか・なぜ・やらないこと
│  ├─ tech.md         #   技術スタック・制約・性能予算
│  ├─ structure.md    #   ディレクトリ・命名・依存関係の規約
│  ├─ assets.md       #   アセット方針と仮アセット一覧
│  └─ glossary.md     #   用語集
├─ features/          # 機能ごとの仕様（要件 → 設計 → タスク）
│  └─ NNN-name/
│     ├─ requirements.md
│     ├─ design.md
│     └─ tasks.md
├─ decisions/         # ADR（アーキテクチャ決定記録）
└─ _templates/        # 各ドキュメントの雛形
```

---

## ワークフロー

```
requirements.md ──合意──▶ design.md ──合意──▶ tasks.md ──▶ 実装 + テスト ──▶ implemented
     (何を)                  (どう)               (手順)
```

1. **requirements.md** を書く。ユーザーストーリーと、EARS形式の受け入れ基準を書き、基準ごとにIDを振る。
2. レビューして合意したら `status: approved` にする。
3. **design.md** を書く。モジュール構成、インターフェース、データ構造、調整パラメータを決め、合意したら `approved` にする。
4. **tasks.md** を作る。実装の手順をチェックリストにし、各タスクから対応するREQ IDを参照する。
5. 実装する。テスト名にREQ IDを入れる。
6. すべての受け入れ基準をテストか手動確認で検証したら、3ファイルとも `status: implemented` にする。

### 変更のルール
- **仕様変更は、必ず仕様の更新を先に行う。** コードだけを先に変えない。
- 実装中に仕様の誤りや不足に気づいたら、まず仕様を直す。直した内容は、同じコミットかその直前のコミットに含める。
- 合意済み（approved / implemented）の要件を変えるときは、requirements.md 末尾の「変更履歴」に記録する。
- 全体方針（steering）や技術選定を変えるときは、`decisions/` にADRを追加する。

---

## ステータス

各ファイルの先頭に、YAMLフロントマターを書く。

```yaml
---
id: 002-sled-control
status: draft        # draft | approved | implemented | deprecated
owner:               # 執筆中の担当。空なら誰も作業していない（AGENTS.md「着手の宣言」）
updated: 2026-12-04
---
```

**`approved` にできるのは人間（プロジェクトオーナー）だけ。** エージェントは `draft` まで書いてレビューを依頼する。

**委任承認**：人間が明示的に承認を任せた場合に限り、エージェントが `approved` にしてよい。その場合はフロントマターに次の行を加え、あとで人間がまとめてレビューする。レビューが済んだら、この行を消す。
```yaml
approved_by: delegated   # 人間の委任によりエージェントが承認（要レビュー）
```
- 2026-12-04：プロジェクトオーナーが、002〜007 の要件・設計・タスクの承認を Claude に委任した（「仮アセットで進められるところまで進める」ため）。
- 2026-12-04：プロジェクトオーナーが、011（コースの起伏とカーブ）の承認も Claude に委任した。
- 2026-12-04：プロジェクトオーナーが、012（雪の表現）の承認も Claude に委任した。
- 2026-12-05：プロジェクトオーナーが、008（サウンド）の BGM と音のオン・オフの承認も Claude に委任した。
- 2026-12-05：プロジェクトオーナーが、008（サウンド）の効果音（ジェット音、雪の音、走り・得点・画面の音）の追加の承認も Claude に委任した。
- 2026-12-05：プロジェクトオーナーが、013（敵 NPC・ライバルソリ）の要件・設計・タスクの承認を Antigravity に委任した。

| status | 意味 |
|---|---|
| `draft` | 書きかけ・レビュー前 |
| `approved` | 合意済み。この内容で次の段階へ進んでよい |
| `implemented` | 実装済み。受け入れ基準を検証済み |
| `deprecated` | 廃止。経緯を残すために削除しない |

---

## ID規約

| 種類 | 形式 | 例 |
|---|---|---|
| 機能 | `NNN-kebab-name` | `002-sled-control` |
| 要件（受け入れ基準） | `REQ-<AREA>-NN` | `REQ-SLED-03` |
| 非機能要件 | `NFR-<AREA>-NN` | `NFR-SLED-01` |
| タスク | `T-<AREA>-NN` | `T-SLED-05` |
| ADR | `NNNN-kebab-title` | `0002-cloudflare-workers-static-assets` |

**AREAコード**

| AREA | 機能 |
|---|---|
| `SETUP` | 001 プロジェクト基盤 |
| `SLED` | 002 ソリ操作 |
| `CAM` | 003 追従カメラ |
| `STAGE` | 004 ステージ生成 |
| `OBS` | 005 障害物・衝突 |
| `FEEL` | 006 爽快演出 |
| `FLOW` | 007 ゲームフロー・UI |
| `AUDIO` | 008 サウンド |
| `PERF` | 009 モバイル最適化 |
| `DEPLOY` | 010 デプロイ・CI |
| `COURSE` | 011 コースの起伏とカーブ |
| `SNOW` | 012 雪の表現 |
| `RIVAL` | 013 敵 NPC（ライバルソリ） |

IDは一度振ったら **再利用しない**。要件を廃止しても番号は欠番のまま残す。

---

## トレーサビリティ（要件からテストまでの追跡）

- tasks.md の各タスクに、対応するREQ IDを書く：`- [ ] T-SLED-03 ドラッグ量を横速度に変換する (REQ-SLED-01, REQ-SLED-02)`
- テスト名にREQ IDを入れる：`it('[REQ-SLED-02] 道幅の端で止まる', ...)`
- 自動テストできない要件（触り心地など）は、tasks.md に「手動検証」の項目として書く。
- 将来、テストのないREQを洗い出すスクリプトを用意する（`scripts/trace.ts`。001で検討する）。

---

## 機能ステータス一覧

| # | 機能 | requirements | design | tasks | マイルストーン |
|---|---|---|---|---|---|
| 001 | [project-setup](features/001-project-setup/) | approved | approved | draft（実装済み・実機検証待ち） | M0 |
| 002 | [sled-control](features/002-sled-control/) | approved | approved※ | approved※（実装済み・実機検証待ち） | M1 |
| 003 | [follow-camera](features/003-follow-camera/) | approved※ | approved※ | approved※（実装済み・実機検証待ち） | M1 |
| 004 | [stage-generation](features/004-stage-generation/) | approved※ | approved※ | approved※（実装済み・実機検証待ち） | M2 |
| 005 | [obstacles-collision](features/005-obstacles-collision/) | approved※ | approved※ | approved※（実装済み・実機検証待ち） | M2 |
| 006 | [game-feel](features/006-game-feel/) | approved※ | approved※ | approved※（実装中） | M3 |
| 007 | [game-flow-ui](features/007-game-flow-ui/) | approved※ | approved※ | approved※（実装済み・実機検証待ち） | M4 |
| 008 | [audio](features/008-audio/) | approved※ | approved※ | approved※（実装済み・実機検証待ち） | M5 |
| 009 | mobile-performance | — | — | — | M6 |
| 010 | deploy | — | — | — | M6 |
| 011 | [course-shape](features/011-course-shape/) | approved※ | approved※ | approved※（実装中） | M3 |
| 012 | [snow](features/012-snow/) | approved※ | approved※ | approved※（実装済み・実機検証待ち） | M3 |
| 013 | [rival-npc](features/013-rival-npc/) | approved※ | approved※ | approved※（実装済み・実機検証待ち） | M7 |

「—」はファイル未作成。着手するときに `_templates/` から作る。
※ は委任承認（`approved_by: delegated`）。人間のレビュー待ち。
