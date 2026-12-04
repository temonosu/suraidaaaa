---
status: accepted
date: 2026-12-04
---

# 0002. 配信にCloudflare Workers（Static Assets）を使う

## 背景
Cloudflareで配信することは決まっている。Cloudflareには、静的サイトを配信する方法が2つある。
- Cloudflare Pages
- Cloudflare Workers の Static Assets 機能

## 選択肢
| 案 | 長所 | 短所 |
|---|---|---|
| **Workers（Static Assets）** | Cloudflareが新規案件に推奨している。後からAPI（ランキングなど）を同じWorkerに足せる。D1やKVとの連携が素直 | 設定ファイル（wrangler）を自分で書く必要がある |
| Pages | 静的サイトの設定が簡単 | 新機能はWorkers側に集約されつつある。APIを足すときはPages Functionsになる |

## 決定
**Workers の Static Assets** で、Viteのビルド結果（`dist/`）を配信する。

```jsonc
// wrangler.jsonc（予定）
{
  "name": "jet-sled",
  "compatibility_date": "2026-12-01",
  "assets": {
    "directory": "./dist",
    "not_found_handling": "single-page-application"
  }
}
```

## 結果
- M0では、手動で `npx wrangler deploy` を実行してデプロイする。
- M6では、GitHubとWorkers Buildsを連携し、pushで自動デプロイする。プルリクエストごとのプレビューURLも出す（010で仕様化する）。
- ランキングAPIが必要になったら、`main` にWorkerスクリプトを追加し、D1を使う（M7）。
- Pagesに切り替える場合も、`wrangler pages deploy dist` で同じ成果物を配信できる。
