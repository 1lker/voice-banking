/** Architecture + Methodology pages: every number there is computed, so the computation must work. */
import { describe, expect, it } from 'vitest';
import { getCodebaseFacts, getLiveFacts } from '@/features/research/api/data';

process.env.STUDIO_LLM = 'off';

describe('research facts', () => {
  it('computes live facts from the running platform', async () => {
    const f = await getLiveFacts();
    expect(f.banks.length).toBeGreaterThanOrEqual(2);
    expect(f.suite.runs.length).toBe(f.suite.scenarios * f.banks.length);
    expect(f.suite.runs.every((r) => r.passed)).toBe(true);
    expect(f.suite.runs.some((r) => r.steps.some((s) => s.decision === 'confirm'))).toBe(true);
    expect(f.toolPath.read.n).toBeGreaterThan(10);
    expect(f.shadow?.calls).toBeGreaterThan(0);
    expect(f.banks[0].context.toolSchemaChars).toBeGreaterThan(100);
    expect(f.guardBench?.toolPathAllOn.n).toBeGreaterThan(10);
    expect(f.catalogs[0]?.intents).toBeGreaterThan(100);
  }, 90_000);

  it('computes codebase facts from the source tree', () => {
    const c = getCodebaseFacts();
    expect(c.areas.find((a) => a.id === 'per-bank')!.lines).toBeGreaterThan(0);
    expect(c.areas.find((a) => a.id === 'policy')!.lines).toBeGreaterThan(0);
    expect(c.tests.cases).toBeGreaterThan(0);
  });
});
