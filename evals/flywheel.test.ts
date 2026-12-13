/** Deployment flywheel: the second bank in a market inherits what the first bank's test team approved. */
import { beforeAll, describe, expect, it } from 'vitest';
import { compileBankPack } from '@/platform/studio/compile';
import { flywheelView } from '@/platform/studio/flywheel';
import { humanTotal } from '@/platform/studio/flywheel-types';
import { feeKind, fold } from '@/platform/studio/scenarios';
import { clearLedgerMemory, ledgerNow } from '@/platform/studio/ledger';
import {
  deploy,
  generate,
  loadSample,
  logEvent,
  resetStudio,
  reviewScenario,
  runEvaluation,
  runState,
  setMaterials,
  setPack,
  signoff,
  studio
} from '@/platform/studio/store';

process.env.STUDIO_LLM = 'off';

/** One full Studio run, the way the page drives it. */
async function goLive(id: string, reviewer: string) {
  resetStudio();
  setMaterials(loadSample(id));
  logEvent('compile_started');
  setPack(await compileBankPack(studio().materials, () => {}), 'cached');
  const scenarios = await generate();
  const pending = scenarios.filter((s) => s.review.status === 'pending').length;
  if (pending) reviewScenario({ status: 'approved', reviewer });
  await runEvaluation();
  deploy();
  signoff({ intent: 'card_freeze', reviewer, status: 'approved', comment: '' });
  return { pending, scenarios: studio().scenarios };
}

describe('template keys do not depend on how a compile spells things', () => {
  it('the same fee maps to one kind whatever code the model chose', () => {
    const kind = (code: string, tr = '') => feeKind({ code, name: { tr } });
    expect(kind('EFT_UCRETI')).toBe('EFT');
    expect(kind('EFT')).toBe('EFT');
    expect(kind('FEE_03', 'EFT ücreti')).toBe('EFT');
    expect(kind('FAST_UCRETI')).toBe('FAST');
    expect(kind('KART_AIDAT')).toBe('CARD_ANNUAL');
    expect(kind('YILLIK_UCRET', 'Kredi kartı yıllık ücreti')).toBe('CARD_ANNUAL');
    expect(kind('HAVALE_UCRETI')).toBe('HAVALE');
    expect(kind('KIRALIK_KASA')).toBe('KIRALIK_KASA');
  });

  it('trigger phrases fold spelling variants together', () => {
    expect(fold('şikâyet edeceğim')).toBe(fold('Şikayet edeceğim'));
    expect(fold('BDDK')).toBe('bddk');
  });
});

describe('deployment flywheel', () => {
  beforeAll(() => clearLedgerMemory());

  it('first bank: nothing to inherit from the market, every scenario is reviewed here', async () => {
    const { pending, scenarios } = await goLive('yapikredi', 'YK QA');
    const [rec] = ledgerNow();
    expect(rec.bankId).toBe('yapikredi');
    expect(rec.status).toBe('live');
    expect(scenarios.some((s) => s.inherited)).toBe(false);
    expect(rec.human.scenariosInherited).toBe(0);
    expect(rec.human.scenariosToReview).toBe(pending);
    expect(rec.counts.scenarios.market).toBe(0);
    expect(rec.counts.policies.market).toBe(0);
    expect(rec.counts.intents.core).toBeGreaterThan(800);
    expect(rec.templates.length).toBeGreaterThan(10);
    expect(rec.time.sourcesToLiveMs).toBeGreaterThan(0);
  }, 60000);

  it('second bank in the market: inherits approvals, each traceable to bank and reviewer', async () => {
    const first = ledgerNow()[0];
    const { pending, scenarios } = await goLive('kapadokya', 'KK QA');
    const rec = ledgerNow().find((r) => r.bankId === 'kapadokya')!;
    const inherited = scenarios.filter((s) => s.inherited);
    expect(inherited.length).toBeGreaterThan(5);
    expect(inherited.every((s) => s.inherited!.bankId === 'yapikredi')).toBe(true);
    expect(inherited.every((s) => s.review.status === 'approved')).toBe(true);
    expect(rec.human.scenariosInherited).toBe(inherited.length);
    expect(rec.human.scenariosToReview).toBe(pending);
    expect(rec.human.scenariosToReview).toBeLessThan(first.human.scenariosToReview);
    expect(humanTotal(rec.human)).toBeLessThan(humanTotal(first.human));

    const traced = rec.items.filter((i) => i.category === 'scenarios' && i.origin === 'market');
    expect(traced.length).toBe(inherited.length);
    expect(
      traced.every((i) => i.from?.deploymentId === first.id && i.from.reviewer === 'YK QA')
    ).toBe(true);
    // Its own new approvals are not in the first bank's contribution: they grow the pack.
    const firstKeys = new Set(first.templates.map((t) => t.key));
    expect(rec.templates.every((t) => !firstKeys.has(t.key))).toBe(true);

    const view = flywheelView(ledgerNow(), runState(), false);
    expect(view.deployments.map((d) => [d.n, d.bankId])).toEqual([
      [1, 'yapikredi'],
      [2, 'kapadokya']
    ]);
    expect(view.currentN).toBe(2);
    expect(view.deployments[1].packSizeAfter).toBe(first.templates.length + rec.templates.length);
    expect(view.marketPack.templates.length).toBe(view.deployments[1].packSizeAfter);
  }, 60000);

  it('re-running the first bank after the second keeps it as the baseline', async () => {
    const before = ledgerNow()
      .filter((r) => r.bankId === 'yapikredi')
      .at(-1)!;
    const { scenarios } = await goLive('yapikredi', 'YK QA');
    expect(scenarios.some((s) => s.inherited)).toBe(false);
    const again = ledgerNow()
      .filter((r) => r.bankId === 'yapikredi')
      .at(-1)!;
    expect(again.id).not.toBe(before.id);
    expect(again.human.scenariosToReview).toBe(before.human.scenariosToReview);
    expect(again.templates.map((t) => t.key)).toEqual(before.templates.map((t) => t.key));

    // And the second bank, re-run, still inherits the same approvals from the first.
    const kk = ledgerNow()
      .filter((r) => r.bankId === 'kapadokya')
      .at(-1)!;
    await goLive('kapadokya', 'KK QA');
    const kk2 = ledgerNow()
      .filter((r) => r.bankId === 'kapadokya')
      .at(-1)!;
    expect(kk2.human.scenariosInherited).toBe(kk.human.scenariosInherited);
    expect(kk2.human.scenariosToReview).toBe(kk.human.scenariosToReview);
    const view = flywheelView(ledgerNow(), runState(), false);
    expect(view.deployments.map((d) => d.bankId)).toEqual(['yapikredi', 'kapadokya']);
  }, 120000);

  it("a bank's own review replaces an inherited approval", () => {
    const s = studio().scenarios.find((x) => x.inherited)!;
    reviewScenario({ id: s.id, status: 'rejected', reviewer: 'KK QA' });
    expect(studio().scenarios.find((x) => x.id === s.id)!.inherited).toBeUndefined();
    resetStudio();
  });
});
