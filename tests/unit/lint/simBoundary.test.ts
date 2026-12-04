import { ESLint } from 'eslint';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const cwd = join(import.meta.dirname, '../../..');

async function lintSim(code: string): Promise<string[]> {
  const eslint = new ESLint({ cwd });
  const [result] = await eslint.lintText(code, { filePath: join(cwd, 'src/sim/__probe__.ts') });
  return (result?.messages ?? []).map((m) => m.ruleId ?? m.message);
}

describe('sim の依存の制約', () => {
  it('[REQ-SETUP-04] sim から three を import すると lint エラーになる', async () => {
    const rules = await lintSim(
      `import { Vector3 } from 'three';\nexport const v = new Vector3();\n`,
    );
    expect(rules).toContain('no-restricted-imports');
  });

  it('[REQ-SETUP-04] sim から render / ui / audio を import すると lint エラーになる', async () => {
    for (const path of ['../render/scene/DemoScene.ts', '../ui/screens.ts', '../audio/x.ts']) {
      const rules = await lintSim(`import * as m from '${path}';\nexport const x = m;\n`);
      expect(rules, path).toContain('no-restricted-imports');
    }
  });

  it('[REQ-SETUP-04] sim で document や window を使うと lint エラーになる', async () => {
    const rules = await lintSim(`export const t = document.title + window.name;\n`);
    expect(rules.filter((r) => r === 'no-restricted-globals')).toHaveLength(2);
  });

  it('[REQ-SETUP-04] sim から config を import するのは許される', async () => {
    const rules = await lintSim(
      `import { tuning } from '../config/tuning.ts';\nexport const t = tuning;\n`,
    );
    expect(rules).toEqual([]);
  });
});
