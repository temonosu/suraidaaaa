/**
 * 仕様（requirements.md）とテストの対応を調べる（REQ-SETUP-07）。
 * ファイルの読み書きはしない純粋関数だけを置く。
 */

export interface ReqEntry {
  /** REQ-XXX-NN または NFR-XXX-NN */
  readonly id: string;
  /** 機能のディレクトリ名（例：002-sled-control） */
  readonly feature: string;
  /** 検証方法（unit / e2e / manual） */
  readonly methods: readonly string[];
  /** requirements.md の status */
  readonly featureStatus: string;
}

const HEADING_RE = /^#{2,6}\s+((?:REQ|NFR)-[A-Z]+-\d+)\b/;
const ANY_HEADING_RE = /^#{1,6}\s/;
const VERIFY_RE = /^-\s*検証\s*[:：]\s*(.+)$/;
const METHOD_RE = /\b(unit|e2e|manual)\b/g;
const STATUS_RE = /^status:\s*([\w-]+)/m;
const ID_RE = /\b(?:REQ|NFR)-[A-Z]+-\d+\b/g;
const BRACKET_RE = /\[([^\]\n]*)\]/g;

/** フロントマターの status を取り出す */
export function parseStatus(markdown: string): string {
  const fm = /^---\n([\s\S]*?)\n---/.exec(markdown);
  return (fm && STATUS_RE.exec(fm[1] ?? '')?.[1]) ?? 'unknown';
}

/** requirements.md から、要件の ID と検証方法を取り出す */
export function parseRequirements(markdown: string, feature: string): ReqEntry[] {
  const featureStatus = parseStatus(markdown);
  const entries: ReqEntry[] = [];
  let current: { id: string; methods: string[] } | null = null;

  const flush = (): void => {
    if (current) entries.push({ ...current, feature, featureStatus });
    current = null;
  };

  for (const line of markdown.split(/\r?\n/)) {
    const heading = HEADING_RE.exec(line);
    if (heading?.[1]) {
      flush();
      current = { id: heading[1], methods: [] };
      continue;
    }
    if (ANY_HEADING_RE.test(line)) {
      flush();
      continue;
    }
    const verify = current ? VERIFY_RE.exec(line) : null;
    if (current && verify?.[1]) {
      for (const m of verify[1].matchAll(METHOD_RE)) {
        if (m[1] && !current.methods.includes(m[1])) current.methods.push(m[1]);
      }
    }
  }
  flush();
  return entries;
}

/** テストコードから、角括弧の中に書かれた要件 ID を集める（例：`[REQ-SLED-07]`、`[REQ-A-01, REQ-A-02]`） */
export function findReferencedIds(testSource: string): Set<string> {
  const ids = new Set<string>();
  for (const bracket of testSource.matchAll(BRACKET_RE)) {
    for (const id of (bracket[1] ?? '').matchAll(ID_RE)) ids.add(id[0]);
  }
  return ids;
}

/** 検証方法が unit / e2e なのに、どのテストからも参照されていない要件 */
export function findUntested(
  reqs: readonly ReqEntry[],
  referenced: ReadonlySet<string>,
): ReqEntry[] {
  return reqs.filter(
    (r) => (r.methods.includes('unit') || r.methods.includes('e2e')) && !referenced.has(r.id),
  );
}

/** --strict のときに失敗とみなす要件（実装済みの機能のものだけ） */
export function strictFailures(untested: readonly ReqEntry[]): ReqEntry[] {
  return untested.filter((r) => r.featureStatus === 'implemented');
}
