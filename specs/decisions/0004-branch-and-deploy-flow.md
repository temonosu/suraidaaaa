---
status: accepted
date: 2026-12-04
approved_by: オーナー（チャットでの指示「ルールを書き換えて。Claude は今のブランチを main 扱いして、この場で作業をする。Gemini は別ブランチを使うように」）
---

# 0004. 本番ブランチとデプロイの流れ

## 背景
- これまでの AGENTS.md は「`main` へ直接 push しない。プルリクエストを作り、人間がマージする」という前提だった。
- 実際のリポジトリには `main` がなく、Claude Code の作業ブランチ `claude/gallant-davinci-larg6o` がデフォルトブランチになっている。
- Cloudflare Workers Builds がこのリポジトリとつながっていて、このブランチへの push ごとに本番へビルド・デプロイしている（GitHub のチェック「Workers Builds: suraidaaaa」で確認）。
- そのため、ルールと実態が食い違っていた。

## 決定
- `claude/gallant-davinci-larg6o` を本番ブランチとする（`main` の役割）。push は本番デプロイになる。
- Claude Code は本番ブランチで直接作業し、完了の定義（品質ゲートなど）を満たしてから push する。
- Antigravity（Gemini）は本番ブランチから切った別ブランチ（`antigravity/<NNN>-<内容>`）で作業し、本番ブランチへのプルリクエストを出す。マージは人間が行う。
- 手元からの `npm run deploy` は通常使わない。

## 結果
- Claude Code の変更は、レビューを待たずに公開される。品質ゲートと E2E を通してから push することが、公開前の唯一の確認になる。
- Antigravity の変更は、これまでどおり人間のレビューを経て公開される。
- 本番ブランチの名前は暫定的なもの。`main` に改名する場合は、GitHub のデフォルトブランチ、Cloudflare の本番ブランチの設定、この ADR と AGENTS.md を同時に変える。
