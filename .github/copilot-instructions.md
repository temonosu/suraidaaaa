# GitHub Copilot 向け指示

このリポジトリの共通ルールは、リポジトリ直下の `AGENTS.md` にある。作業前に必ず読み、それに従うこと。
要点：
- 仕様駆動。`specs/` の仕様が正。`approved` になっていない段階は実装しない。`approved` にできるのは人間だけ。
- 着手前に、tasks.md またはフロントマターの `owner` に担当を書いて push する（並行作業のロック）。
- `src/sim/` は `three` や DOM に依存しない純粋なロジックにする。
- テスト名に REQ ID を入れる。
