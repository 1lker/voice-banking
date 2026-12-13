import { describe, expect, it } from 'vitest';
import { interpret } from '@/platform/ops/interpret';
import {
  approveChange,
  evaluateChange,
  proposeChange,
  rollbackChange,
  shipChange
} from '@/platform/ops/policy-change';
import { listRequests, recordRequest } from '@/platform/ops/requests';
import { startCall } from '@/platform/runtime/calls';
import { handleToolCall } from '@/platform/runtime/orchestrator';
import { getBank, setActiveBank } from '@/platform/runtime/state';

// ilker's exact sentence from the demo screen.
const SAID =
  'kart limit değişikliği isteyen müşterilerimiz sadece mobil uygulamadan bunu yapabilirler';

async function customerAsksLimit(bankId: string, args: Record<string, unknown>) {
  setActiveBank(bankId);
  const cust = getBank(bankId).demoCustomers[0];
  const s = await startCall({ customerId: cust.id, channel: 'web', mode: 'ptt' });
  return (await handleToolCall(s.call.id, 'card_limit', args)) as Record<string, any>;
}

describe('channel redirect knob (only in the mobile app)', () => {
  it('reads the sentence as card_limit -> mobile_app', async () => {
    expect((await interpret(getBank('bogazici'), SAID)).edits).toEqual([
      {
        path: 'policy.channelRedirects',
        value: { capability: 'card_limit', channel: 'mobile_app' }
      }
    ]);
  });

  it('sentence -> scenarios + gate -> approval -> live: change is redirected with SMS, reading still works', async () => {
    const c = proposeChange({
      bankId: 'bogazici',
      edits: (await interpret(getBank('bogazici'), SAID)).edits,
      provenance: {
        speaker: 'Zeynep Arslan',
        role: 'Kart Operasyon',
        utterance: SAID,
        at: new Date().toISOString(),
        channel: 'text'
      },
      engine: 'rules'
    });
    expect(c.summary.tr).toContain('mobil uygulama');
    const ev = await evaluateChange(c.id);
    expect(ev.gate!.regressions).toEqual([]);
    const ids = ev.gate!.generated.map((g) => g.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'redirect.card_limit.change',
        'redirect.card_limit.read',
        'redirect.other_request'
      ])
    );
    expect(ev.gate!.generated.every((g) => g.passed)).toBe(true);
    // Today the change is done on the call; after the rule it is redirected.
    const change = ev.gate!.generated.find((g) => g.id === 'redirect.card_limit.change')!;
    expect([change.before, change.after]).toEqual(['confirm', 'deny']);
    const line = ev.lines!.find((l) => l.ruleId === 'channel.redirect')!;
    expect(line.text).toContain('mobil uygulamamız');
    approveChange(c.id, 'Selin Kaya · Test ekibi');
    const live = shipChange(c.id);
    expect(live.status).toBe('live');

    const asked = await customerAsksLimit('bogazici', { change: 'increase' });
    expect(asked.status).toBe('denied');
    expect(asked.say_mode).toBe('verbatim');
    expect(asked.say).toContain('mobil uygulamamız');
    expect(asked.sms_sent?.link).toContain('card_limit');
    const read = await customerAsksLimit('bogazici', {});
    expect(read.status).not.toBe('denied');

    rollbackChange(c.id);
    expect(getBank('bogazici').policy.channelRedirects?.card_limit).toBeUndefined();
  }, 60_000);

  it('refuses a redirect the sentence does not state, and keeps unmapped requests for the platform backlog', async () => {
    expect(() =>
      proposeChange({
        bankId: 'bogazici',
        edits: [{ path: 'policy.channelRedirects', value: 'password_reset:branch' }],
        provenance: {
          speaker: 'Zeynep',
          role: '',
          utterance: SAID,
          at: new Date().toISOString(),
          channel: 'voice'
        },
        engine: 'gemini-live'
      })
    ).toThrow();
    recordRequest({
      bankId: 'bogazici',
      utterance: 'Yeni bir kredi ürünü ekleyelim',
      speaker: 'Zeynep',
      channel: 'text'
    });
    recordRequest({
      bankId: 'bogazici',
      utterance: 'yeni bir kredi ürünü ekleyelim',
      speaker: 'Zeynep',
      channel: 'text'
    });
    const reqs = await listRequests('bogazici');
    expect(reqs.filter((r) => /kredi ürünü/i.test(r.utterance))).toHaveLength(1);
  });
});
