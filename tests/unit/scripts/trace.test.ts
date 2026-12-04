import { describe, expect, it } from 'vitest';
import {
  findReferencedIds,
  findUntested,
  parseRequirements,
  parseStatus,
  strictFailures,
} from '../../../scripts/trace/lib.ts';

const SAMPLE = `---
id: 099-sample
status: implemented
owner:
---

# 099 サンプル — 要件

### 前進

#### REQ-SMP-01 自動テストする要件
WHEN …
THE SYSTEM SHALL …

- 検証: unit
- 対応ストーリー: US-1

#### REQ-SMP-02 E2E と手動
- 検証: e2e（ブラウザで確認）、manual

#### REQ-SMP-03 手動だけ
- 検証: manual

## 非機能要件
### NFR-SMP-01 性能
- 検証: unit

## スコープ外
- 検証: unit ← 見出しの外なので無視される
`;

describe('トレーサビリティ', () => {
  it('[REQ-SETUP-07] フロントマターの status を読む', () => {
    expect(parseStatus(SAMPLE)).toBe('implemented');
    expect(parseStatus('# no front matter')).toBe('unknown');
  });

  it('[REQ-SETUP-07] 要件 ID と検証方法を取り出す', () => {
    const reqs = parseRequirements(SAMPLE, '099-sample');
    expect(reqs.map((r) => [r.id, r.methods])).toEqual([
      ['REQ-SMP-01', ['unit']],
      ['REQ-SMP-02', ['e2e', 'manual']],
      ['REQ-SMP-03', ['manual']],
      ['NFR-SMP-01', ['unit']],
    ]);
    expect(reqs.every((r) => r.feature === '099-sample' && r.featureStatus === 'implemented')).toBe(
      true,
    );
  });

  it('[REQ-SETUP-07] テストコードの角括弧から ID を集める', () => {
    const src = `
      it('[REQ-SMP-01] 単独', () => {});
      it('[REQ-SMP-02, NFR-SMP-01] 複数', () => {});
      // REQ-SMP-03 は角括弧の外なので数えない
    `;
    expect([...findReferencedIds(src)].sort()).toEqual(['NFR-SMP-01', 'REQ-SMP-01', 'REQ-SMP-02']);
  });

  it('[REQ-SETUP-07] unit / e2e なのにテストのない要件を一覧にする（manual は対象外）', () => {
    const reqs = parseRequirements(SAMPLE, '099-sample');
    const untested = findUntested(reqs, new Set(['REQ-SMP-01']));
    expect(untested.map((r) => r.id)).toEqual(['REQ-SMP-02', 'NFR-SMP-01']);
  });

  it('[REQ-SETUP-07] --strict で失敗とみなすのは implemented の機能だけ', () => {
    const done = parseRequirements(SAMPLE, '099-sample');
    const wip = parseRequirements(SAMPLE.replace('status: implemented', 'status: approved'), 'x');
    expect(strictFailures(findUntested(done, new Set()))).toHaveLength(3);
    expect(strictFailures(findUntested(wip, new Set()))).toHaveLength(0);
  });
});
