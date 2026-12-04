/**
 * npm run trace [-- --strict]
 * テストから参照されていない要件 ID を一覧表示する（REQ-SETUP-07）。
 * --strict を付けると、status が implemented の機能に未テストの要件があれば終了コード 1 を返す。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  findReferencedIds,
  findUntested,
  parseRequirements,
  strictFailures,
  type ReqEntry,
} from './trace/lib.ts';

const root = join(import.meta.dirname, '..');
const strict = process.argv.includes('--strict');

function listFiles(dir: string, pattern: RegExp): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => pattern.test(f))
    .map((f) => join(dir, f));
}

const featuresDir = join(root, 'specs/features');
const reqs: ReqEntry[] = [];
for (const feature of existsSync(featuresDir) ? readdirSync(featuresDir).sort() : []) {
  const file = join(featuresDir, feature, 'requirements.md');
  if (existsSync(file)) reqs.push(...parseRequirements(readFileSync(file, 'utf8'), feature));
}

const testFiles = [
  ...listFiles(join(root, 'tests/unit'), /\.test\.ts$/),
  ...listFiles(join(root, 'tests/e2e'), /\.spec\.ts$/),
];
const referenced = new Set<string>();
for (const file of testFiles) {
  for (const id of findReferencedIds(readFileSync(file, 'utf8'))) referenced.add(id);
}

const untested = findUntested(reqs, referenced);
const automated = reqs.filter((r) => r.methods.includes('unit') || r.methods.includes('e2e'));
console.log(
  `要件 ${reqs.length} 件（自動テスト対象 ${automated.length} 件）、テストファイル ${testFiles.length} 件を確認しました。`,
);

if (untested.length === 0) {
  console.log('✔ 自動テスト対象の要件は、すべてテストから参照されています。');
} else {
  console.log(`\nテストから参照されていない要件：${untested.length} 件`);
  const byFeature = new Map<string, ReqEntry[]>();
  for (const r of untested) {
    const key = `${r.feature}（${r.featureStatus}）`;
    byFeature.set(key, [...(byFeature.get(key) ?? []), r]);
  }
  for (const [feature, list] of byFeature) {
    console.log(`\n  ${feature}`);
    for (const r of list) console.log(`    - ${r.id}  [${r.methods.join(', ')}]`);
  }
}

const failures = strictFailures(untested);
if (strict && failures.length > 0) {
  console.error(
    `\n✖ --strict: 実装済み（implemented）の機能に未テストの要件が ${failures.length} 件あります。`,
  );
  process.exit(1);
}
