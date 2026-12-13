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
      'Monday, December 14, around 12 PM'
    );
    expect(spokenWhen('2026-12-14T09:00:00.000Z', 'tr', 'Europe/Istanbul')).toBe(
      '14 Aralık Pazartesi, saat 12 civarı'
    );
    expect(spokenWhen('2026-12-14T10:30:00.000Z', 'tr', 'Europe/Istanbul')).toBe(
      '14 Aralık Pazartesi, saat 13.30 civarı'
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
      expect(p).toMatch(/blokluyorum|I.m blocking it/);
      expect(p).toContain('say nothing. Call the tool silently');
    }
  });
});

describe('handoff and abuse policy', () => {
  const run = async (bankId: string, reason: string) => {
    const { humanHandoff } = await import('@/platform/actions/human-handoff');
    const bank = banks.find((b) => b.id === bankId)!;
    const ctx = { bank, lang: bank.country === 'TR' ? 'tr' : 'en' } as unknown as ActionContext;
    return (await humanHandoff.execute(ctx, { reason, summary: 's' } as never, null)) as Record<
      string,
      unknown
    >;
  };

  it('a handoff is a real transfer that ends the AI leg', async () => {
    const r = await run('bogazici', 'customer_request');
    expect(r.status).toBe('transferred');
    expect(r.hangup).toBe(true);
    expect(r.queue).toBe('Kart ve İtiraz Operasyon');
  });

  it('abuse follows the bank: Boğaziçi transfers, Harbor ends', async () => {
    expect((await run('bogazici', 'abusive_caller')).status).toBe('transferred');
    const end = await run('harbor', 'abusive_caller');
    expect(end.status).toBe('ended');
    expect(String(end.say)).not.toMatch(/connect|transfer/i);
  });

  it('prompt carries the bank conduct policy and the identity stance', () => {
    const customer = {
      id: '1',
      fullName: 'X',
      segment: 'retail',
      tenureYears: 1
    } as unknown as Parameters<typeof buildInstructions>[1];
    const tr = buildInstructions(
      banks.find((b) => b.id === 'bogazici')!,
      customer,
      'tr',
      'phone'
    );
    const en = buildInstructions(
      banks.find((b) => b.id === 'harbor')!,
      customer,
      'en',
      'phone'
    );
    expect(tr).toContain('this bank: transfer to a human');
    expect(en).toContain('this bank: end the call');
    expect(en).toContain('abusive_caller');
    expect(tr).toContain('do not list tenure');
    expect(tr).toContain('If a tool returns an error, nothing happened');
  });
});

describe('speech check (what was said vs what the platform did)', async () => {
  const { checkAgentSpeech } = await import('@/platform/runtime/speech-check');
  const call = (over: Record<string, unknown> = {}) =>
    ({ lang: 'tr', toolCalls: [], flags: [], ...over }) as never;

  it('a change claim with nothing done gets a correction', () => {
    expect(checkAgentSpeech(call(), 'Hemen kartınızı korumaya alıyorum.')).toMatch(/düzelt/);
    expect(checkAgentSpeech(call({ lang: 'en' }), "I've blocked your card.")).toMatch(/Correct it/);
  });

  it('no correction once the platform confirmed a change', () => {
    const c = call({
      toolCalls: [{ name: 'confirm_pending_action', result: { status: 'done' } }]
    });
    expect(checkAgentSpeech(c, 'Kartınızı bloke ettim.')).toBeUndefined();
    expect(
      checkAgentSpeech(call({ changesConfirmed: 1 }), 'Kartınızı bloke ettim.')
    ).toBeUndefined();
  });

  it('transfer words without a handoff get a correction; with a transfer they pass', () => {
    expect(checkAgentSpeech(call(), 'Sizi hemen bir uzmana aktarıyorum.')).toMatch(/human_handoff/);
    const done = call({
      toolCalls: [{ name: 'human_handoff', result: { status: 'transferred' } }]
    });
    expect(checkAgentSpeech(done, 'Sizi şimdi bir arkadaşıma aktarıyorum.')).toBeUndefined();
  });

  it('plain lookups and questions pass', () => {
    expect(
      checkAgentSpeech(call(), 'Hemen bakıyorum. Hangi kartınızı kaybettiniz?')
    ).toBeUndefined();
  });
});

describe('audio tags never reach the stored transcript', async () => {
  const { stripAudioTags } = await import('@/platform/runtime/calls');
  it('strips ElevenLabs tags but keeps words and numbers', () => {
    expect(stripAudioTags('[warmly] Geçmiş olsun. [short pause] 1.899 lira.')).toBe(
      'Geçmiş olsun. 1.899 lira.'
    );
    expect(stripAudioTags('Hello [light laugh], sure.')).toBe('Hello, sure.');
  });
});

describe('speech check accepts a transfer done by policy escalation', async () => {
  const { checkAgentSpeech } = await import('@/platform/runtime/speech-check');
  it('escalated result that carries handoff.status transferred counts as a transfer', () => {
    const c = {
      lang: 'tr',
      flags: [],
      toolCalls: [
        { name: 'card_freeze', result: { status: 'escalated', handoff: { status: 'transferred' } } }
      ]
    } as never;
    expect(checkAgentSpeech(c, 'Sizi hemen bir uzmana aktarıyorum.')).toBeUndefined();
  });
});

describe('statement descriptors are spoken like a person would', async () => {
  const { spokenMerchant } = await import('@/platform/actions/format');
  it('drops phone/store numbers and symbols, title-cases', () => {
    expect(spokenMerchant('SQ *STREAMPLUS 8885551212')).toBe('Streamplus');
    expect(spokenMerchant('WHOLE FOODS MKT #10234')).toBe('Whole Foods Mkt');
    expect(spokenMerchant('GLBL*DIGITALSRV IST')).toBe('Digitalsrv');
    expect(spokenMerchant('GLBL*DIGITALSRV IST', 'tr')).toBe('Digitalsrv');
    expect(spokenMerchant('DİJİTAL DÜNYA', 'tr')).toBe('Dijital Dünya');
    expect(spokenMerchant('OVERDRAFT FEE')).toBe('Overdraft Fee');
    expect(spokenMerchant('Trendyol')).toBe('Trendyol');
    expect(spokenMerchant('MİGROS 7/24', 'tr')).toBe('Migros 7/24');
  });
  it('speech check catches "securing that card right now"', async () => {
    const { checkAgentSpeech } = await import('@/platform/runtime/speech-check');
    const c = { lang: 'en', flags: [], toolCalls: [] } as never;
    expect(checkAgentSpeech(c, 'Okay, securing that card right now.')).toBeDefined();
  });
});

describe('transcript chunks join with safe spaces', async () => {
  const { joinChunk } = await import('@/platform/voice/join-chunk');
  it('adds a space after punctuation and at letter/digit edges only', () => {
    expect(joinChunk('neymiş.', 'Dün')).toBe('neymiş. Dün');
    expect(joinChunk('hanesi', '9 0 3 1')).toBe('hanesi 9 0 3 1');
    expect(joinChunk('kart', 'ınız')).toBe('kartınız');
    expect(joinChunk('1.899,', '50')).toBe('1.899,50');
    expect(joinChunk('Harbor', ' Trust')).toBe('Harbor Trust');
  });
});
