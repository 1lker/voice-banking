/** Deployment Studio: raw materials -> bank pack -> evals + shadow -> sign-off -> deploy -> live intent switch. */
import { describe, expect, it } from 'vitest';
import { buildTools } from '@/platform/agent/build';
import { getCatalog } from '@/platform/catalog/loader';
import { allIntents } from '@/platform/catalog/schema';
import { BankConfigSchema } from '@/platform/config/schema';
import { rt } from '@/platform/runtime/state';
import * as kapadokya from '@/platform/studio/cache/kapadokya';
import * as chase from '@/platform/studio/cache/chase';
import * as isbank from '@/platform/studio/cache/isbank';
import * as yapikredi from '@/platform/studio/cache/yapikredi';
import { checkCitations, checkIntentRouting, compileBankPack } from '@/platform/studio/compile';
import {
  deploy,
  loadSample,
  resetStudio,
  runEvaluation,
  setMaterials,
  setPack,
  setRollout,
  signoff,
  studio,
  studioState
} from '@/platform/studio/store';
import type { CompileEvent } from '@/platform/studio/types';

process.env.STUDIO_LLM = 'off';

async function compileAndEvaluate(id: string) {
  resetStudio();
  setMaterials(loadSample(id));
  const events: CompileEvent[] = [];
  const pack = await compileBankPack(studio().materials, (e) => events.push(e));
  setPack(pack, 'cached');
  expect(events.at(-1)?.type).toBe('done');
  expect(BankConfigSchema.safeParse(pack.config).success).toBe(true);
  const report = await runEvaluation();
  expect(report.intents.flatMap((i) => i.suite.failures)).toEqual([]);
  expect(report.suite.passed).toBe(report.suite.total);
  const mismatches = report.shadowCases
    .filter((c) => !c.agree && !c.humanDeviation)
    .map((c) => `${c.callId}: ${c.explanation}`);
  expect(mismatches).toEqual([]);
  return { pack, report };
}

describe('deployment studio', () => {
  it('reviewed caches pass the same compiler tests as model output', () => {
    for (const [id, cache] of [
      ['kapadokya', kapadokya],
      ['yapikredi', yapikredi],
      ['isbank', isbank],
      ['chase', chase]
    ] as const) {
      const m = loadSample(id);
      expect(() => checkIntentRouting(cache.intentPart, m)).not.toThrow();
      expect(() => checkCitations(cache.policyPart, m)).not.toThrow();
    }
  });

  it('Kapadokya: compiles from transcripts + bank scenarios, flags both deviations', async () => {
    const { pack, report } = await compileAndEvaluate('kapadokya');
    expect(pack.config.id).toBe('kapadokya');
    expect(pack.config.demoCustomers[0].name).toBe('Elif Demir');
    expect(pack.studio.catalogStats!.total).toBeGreaterThan(900);
    expect(pack.studio.catalogStats!.compiled).toBeGreaterThan(30);
    const deviations = report.shadowCases.filter((c) => c.humanDeviation).map((c) => c.callId);
    expect(deviations.sort()).toEqual(['KK-2026-11-015', 'KKB-QA-029']);
    expect(pack.studio.coverage!.pct).toBeGreaterThan(0.3);
    resetStudio();
  }, 60000);

  it('İş Bankası (default): compiles offline from the reviewed cache', async () => {
    resetStudio();
    expect(studio().materials.id).toBe('isbank');
    const { pack, report } = await compileAndEvaluate('isbank');
    expect(pack.config.name).toBe('Türkiye İş Bankası');
    expect(pack.config.logo).toBe('/banks/isbank/logo.svg');
    expect(report.shadowCases.length).toBeGreaterThan(90);
    const deviations = report.shadowCases.filter((c) => c.humanDeviation).map((c) => c.callId);
    expect(deviations).toEqual(['ISB-QA-081']);
    resetStudio();
  }, 60000);

  it('Chase: a US bank compiles from its own core shape', async () => {
    const { pack, report } = await compileAndEvaluate('chase');
    expect(pack.config.currency).toBe('USD');
    expect(pack.config.demoCustomers[0].name).toBe('Michael Brennan');
    expect(report.shadowCases.length).toBeGreaterThan(80);
    const deviations = report.shadowCases.filter((c) => c.humanDeviation).map((c) => c.callId);
    expect(deviations).toEqual(['CHS-QA-073']);
    resetStudio();
  }, 60000);

  it('Yapı Kredi: compiles without transcripts, gates live on bank sign-off', async () => {
    const { pack, report } = await compileAndEvaluate('yapikredi');
    expect(pack.config.id).toBe('yapikredi');
    expect(pack.config.logo).toBe('/banks/yapikredi/logo.svg');
    expect(studio().materials.transcripts.every((t) => t.source === 'bank_scenario')).toBe(true);
    expect(report.shadowCases.length).toBeGreaterThan(100);
    const deviations = report.shadowCases.filter((c) => c.humanDeviation).map((c) => c.callId);
    expect(deviations).toEqual(['YKB-QA-034']);
    expect(pack.studio.askBank!.length).toBeGreaterThan(3);
    expect(pack.studio.coverage!.pct).toBeGreaterThan(0.3);
    expect(pack.studio.sources!.find((s) => s.kind === 'transcript')!.files).toBe(0);

    deploy();
    expect(allIntents(getCatalog('yapikredi')).length).toBe(pack.studio.catalogStats!.total);
    const bank = rt().banks.find((b) => b.id === 'yapikredi')!;
    expect(studioState().rollout.card_freeze).toBe('shadow');
    expect(buildTools(bank, 'tr').map((t) => t.name)).not.toContain('card_freeze');
    expect(() => setRollout('card_freeze', 'live')).toThrow(/signed off/);
    signoff({ intent: 'card_freeze', reviewer: 'QA', status: 'approved', comment: '' });
    setRollout('card_freeze', 'live');
    expect(buildTools(bank, 'tr').map((t) => t.name)).toContain('card_freeze');
    signoff({ intent: 'card_freeze', reviewer: 'QA', status: 'changes_requested', comment: 'x' });
    expect(studioState().rollout.card_freeze).toBe('shadow');
    resetStudio();
    expect(rt().banks.some((b) => b.id === 'yapikredi')).toBe(false);
  }, 60000);
});

describe('studio reset', () => {
  it('a bank deployed, reset and compiled again evaluates like a first run', async () => {
    const run = async (id: string) => {
      setMaterials(loadSample(id));
      const pack = await compileBankPack(studio().materials, () => {}, { llm: false });
      setPack(pack, 'cached');
      return runEvaluation();
    };
    resetStudio();
    await run('isbank');
    deploy();
    resetStudio();
    const r = await run('isbank');
    expect(r.suite.passed).toBe(r.suite.total);
  }, 120000);
});
