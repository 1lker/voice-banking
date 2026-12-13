/** CI entry: every scenario in src/platform/evals/suite.ts against every bank pack. */
import { describe, expect, it } from 'vitest';
import { runScenario, SCENARIOS } from '@/platform/evals/suite';
import { rt } from '@/platform/runtime/state';

const banks = rt().banks.map((b) => b.id);

describe.each(banks)('bank pack: %s', (bankId) => {
  it.each(SCENARIOS.map((s) => [s.id, s] as const))(
    '%s',
    async (_id, s) => {
      const r = await runScenario(s, bankId);
      expect(r.error ?? 'ok').toBe('ok');
      // The catalog scenarios route ~1000 held-out examples; give them headroom on a busy machine.
    },
    20_000
  );
});
