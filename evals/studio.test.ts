/** Deployment Studio: raw materials -> bank pack -> evals + shadow -> deploy -> live intent switch. */
import { describe, expect, it } from 'vitest';
import { buildTools } from '@/platform/agent/build';
import { getCatalog } from '@/platform/catalog/loader';
import { allIntents } from '@/platform/catalog/schema';
import { BankConfigSchema } from '@/platform/config/schema';
import { rt } from '@/platform/runtime/state';
import * as cache from '@/platform/studio/cache/kapadokya';
import { checkCitations, checkIntentRouting, compileBankPack } from '@/platform/studio/compile';
import {
  deploy,
  resetStudio,
  runEvaluation,
  setPack,
  setRollout,
  studio,
  studioState
} from '@/platform/studio/store';
import type { CompileEvent } from '@/platform/studio/types';

process.env.STUDIO_LLM = 'off';

describe('deployment studio', () => {
  it('reviewed cache passes the same compiler tests as model output', () => {
    expect(() => checkIntentRouting(cache.intentPart, studio().materials)).not.toThrow();
    expect(() => checkCitations(cache.policyPart, studio().materials)).not.toThrow();
  });

  it('compiles, evaluates, deploys and switches intents live', async () => {
    resetStudio();
    const events: CompileEvent[] = [];
    const pack = await compileBankPack(studio().materials, (e) => events.push(e));
    setPack(pack, 'cached');
    expect(events.at(-1)?.type).toBe('done');
    expect(BankConfigSchema.safeParse(pack.config).success).toBe(true);
    expect(pack.config.id).toBe('kapadokya');
    expect(pack.config.demoCustomers[0].name).toBe('Elif Demir');

    expect(pack.studio.catalogStats!.total).toBeGreaterThan(900);
    expect(pack.studio.catalogStats!.compiled).toBeGreaterThan(30);
    const report = await runEvaluation();
    const failing = report.intents.flatMap((i) => i.suite.failures);
    expect(failing).toEqual([]);
    expect(report.suite.passed).toBe(report.suite.total);
    const deviations = report.shadowCases.filter((c) => c.humanDeviation).map((c) => c.callId);
    expect(deviations).toEqual(['KK-2026-11-015']);
    const mismatches = report.shadowCases.filter((c) => !c.agree && !c.humanDeviation);
    expect(mismatches).toEqual([]);

    deploy();
    expect(allIntents(getCatalog('kapadokya')).length).toBe(pack.studio.catalogStats!.total);
    expect(rt().banks.some((b) => b.id === 'kapadokya')).toBe(true);
    const bank = rt().banks.find((b) => b.id === 'kapadokya')!;
    expect(studioState().rollout.card_freeze).toBe('shadow');
    expect(buildTools(bank, 'tr').map((t) => t.name)).not.toContain('card_freeze');
    setRollout('card_freeze', 'live');
    expect(buildTools(bank, 'tr').map((t) => t.name)).toContain('card_freeze');
    resetStudio();
    expect(rt().banks.some((b) => b.id === 'kapadokya')).toBe(false);
  }, 60000);
});
