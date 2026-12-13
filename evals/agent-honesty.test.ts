import { describe, expect, it } from 'vitest';
import { loadBankConfigs } from '@/platform/config/loader';
import { buildInstructions } from '@/platform/agent/build';
import { ADAPTERS } from '@/platform/adapters/registry';
import { transferStatus } from '@/platform/actions/transfer-status';
import { spokenWhen } from '@/platform/actions/format';
import type { ActionContext } from '@/platform/actions/types';

const banks = loadBankConfigs();

describe('agent only says what the platform returned', () => {
  it('spoken days carry the bank-local weekday', () => {
    // 2026-12-14 is a Monday.
    expect(spokenWhen('2026-12-14T17:00:00.000Z', 'en', 'America/New_York')).toBe(
      'Monday, December 14, around 12:00 PM'
    );
    expect(spokenWhen('2026-12-14T09:00:00.000Z', 'tr', 'Europe/Istanbul')).toBe(
      '14 Aralık Pazartesi, saat 12:00 civarı'
    );
    expect(spokenWhen(undefined, 'en', 'UTC')).toBeUndefined();
  });

  it('a wire held for review has only an estimate, no promised date', async () => {
    const bank = banks.find((b) => b.id === 'harbor')!;
    const adapter = ADAPTERS[bank.core.adapter]();
    const customer = await adapter.getCustomer(bank.demoCustomers[0].id);
    const ctx = {
      bank,
      adapter,
      customer,
      lang: 'en',
      callId: 't',
      utterances: []
    } as unknown as ActionContext;
    const out = (await transferStatus.execute(ctx, {}, null)) as {
      transfers: Record<string, unknown>[];
      guidance: string;
    };
    const wire = out.transfers.find((x) => x.rail === 'WIRE')!;
    expect(wire.status).toBe('held_for_review');
    expect(wire.counterparty).toBe('Bayview Property Mgmt');
    expect(wire.estimateIfReviewClears).toMatch(/around/);
    expect(wire).not.toHaveProperty('expected');
    expect(out.guidance).toContain('do not promise a date');
  });

  it('prompt forbids claiming an action before the tool says so', () => {
    for (const id of ['bogazici', 'harbor']) {
      const bank = banks.find((b) => b.id === id)!;
      const customer = {
        id: '1',
        fullName: 'X',
        segment: 'retail',
        tenureYears: 1
      } as unknown as Parameters<typeof buildInstructions>[1];
      const p = buildInstructions(bank, customer, bank.country === 'TR' ? 'tr' : 'en', 'phone');
      expect(p).toContain('Never say a change is happening or done until a tool result says so');
      expect(p).toContain('never work out a weekday');
      expect(p).toMatch(/blokluyorum|I'm blocking it/);
    }
  });
});
