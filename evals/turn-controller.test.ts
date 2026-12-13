/**
 * Turn controller: the model proposes, code decides AND code writes the commitment.
 * Same path for every voice provider (OpenAI Realtime, Gemini Live, ElevenLabs): handleToolCall.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { sayDigits } from '@/platform/actions/format';
import { heardConfirmation } from '@/platform/agent/turn';
import { addTranscript, startCall } from '@/platform/runtime/calls';
import { confirmGate, handleToolCall } from '@/platform/runtime/orchestrator';
import {
  getAdapter,
  getBank,
  resetSandbox,
  setActiveBank,
  withIsolatedRuntime
} from '@/platform/runtime/state';
import { amountsSaid } from '@/platform/actions/transfer-status';

beforeAll(() => {
  confirmGate.waitMs = 150;
});

async function open(bankId: string, customerIndex = 0, channel: 'phone' | 'web' = 'phone') {
  setActiveBank(bankId);
  const bank = getBank(bankId);
  const s = await startCall({
    customerId: bank.demoCustomers[customerIndex].id,
    channel,
    mode: 'hands-free'
  });
  return {
    ...s,
    adapter: getAdapter(bankId),
    tool: (name: string, args: unknown = {}) =>
      handleToolCall(s.call.id, name, args) as Promise<any>,
    user: (text: string) => addTranscript(s.call.id, 'user', text),
    agent: (text: string) => addTranscript(s.call.id, 'agent', text)
  };
}

const cardStatus = async (c: Awaited<ReturnType<typeof open>>, last4: string) =>
  (await c.adapter.listCards(c.customer.id)).find((x) => x.last4 === last4)?.status;

describe.each(['bogazici', 'harbor'])('turn controller: %s', (bankId) => {
  it('read-back is a code-written line and nothing changes yet', () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId);
      const r = await c.tool('card_freeze', {
        reason: 'lost',
        card_kind: 'credit'
      });
      expect(r.status).toBe('awaiting_confirmation');
      expect(r.phase).toBe('awaiting_confirmation');
      expect(r.not_done).toBeUndefined(); // a parked change is a normal step, not a failure
      expect(r.say_mode).toBe('verbatim');
      expect(r.say).toContain(r.card.spoken);
      expect(r.say).not.toMatch(/\d{2}/); // digits are spoken as words
      expect(r.say).not.toMatch(/press 1|1'e basın/); // no IVR menu; the keypad still works silently
      expect(c.call.phase).toBe('awaiting_confirmation');
    }));

  it('the model cannot confirm for the customer in the same turn', () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId);
      c.user(
        bankId === 'harbor' ? 'I lost my credit card, block it' : 'Kredi kartımı kaybettim, kapatın'
      );
      const r = await c.tool('card_freeze', {
        reason: 'lost',
        card_kind: 'credit'
      });
      const last4 = r.card.lines[0].value.slice(-4);
      const x = await c.tool('confirm_pending_action', { approved: true });
      expect(x.status).toBe('awaiting_confirmation');
      expect(x.not_done).toBe(true);
      expect(x.say).toContain(r.card.spoken);
      expect(await cardStatus(c, last4)).toBe('active');
      expect(c.call.toolCalls.at(-1)?.rules?.[0]).toMatchObject({
        id: 'confirm.explicit_customer_yes',
        passed: false
      });
    }));

  it('a customer turn that arrives late but before the read-back was spoken is not a yes', () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId);
      const r = await c.tool('card_freeze', {
        reason: 'lost',
        card_kind: 'credit'
      });
      c.user(bankId === 'harbor' ? 'yes please block it' : 'evet kapatın'); // STT of the request, landing late
      const x = await c.tool('confirm_pending_action', { approved: true });
      expect(x.status).toBe('awaiting_confirmation');
      expect(await cardStatus(c, r.card.lines[0].value.slice(-4))).toBe('active');
    }));

  it("a customer's no after the read-back blocks an approved=true proposal", () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId);
      const r = await c.tool('card_freeze', {
        reason: 'lost',
        card_kind: 'credit'
      });
      c.agent(r.say);
      c.user(bankId === 'harbor' ? "No, wait, that's the wrong card" : 'Hayır, o kart değil');
      const x = await c.tool('confirm_pending_action', { approved: true });
      expect(x.status).toBe('awaiting_confirmation');
      expect(x.say).not.toContain(r.card.spoken);
      expect(await cardStatus(c, r.card.lines[0].value.slice(-4))).toBe('active');
    }));

  it('after the spoken yes the change runs and the outcome line comes from code', () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId);
      const r = await c.tool('card_freeze', {
        reason: 'lost',
        card_kind: 'credit'
      });
      const last4 = r.card.lines[0].value.slice(-4);
      c.agent(r.say);
      c.user(bankId === 'harbor' ? 'Yes.' : 'Evet.');
      const x = await c.tool('confirm_pending_action', { approved: true });
      expect(x.status).toBe('done');
      expect(x.phase).toBe('open');
      expect(x.say_mode).toBe('verbatim');
      expect(x.say).toContain(sayDigits(last4, c.call.lang));
      expect(await cardStatus(c, last4)).toBe('blocked_lost');
    }));

  it('"[DTMF: 1]" as text is not a yes (real key presses are resolved by the platform); a no changes nothing', () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId);
      const r = await c.tool('card_freeze', {
        reason: 'lost',
        card_kind: 'credit'
      });
      c.agent(r.say);
      c.user('[DTMF: 1]');
      for (let i = 0; i < 3; i++)
        expect((await c.tool('confirm_pending_action', { approved: true })).status).toBe(
          'awaiting_confirmation'
        );
      expect(await cardStatus(c, r.card.lines[0].value.slice(-4))).toBe('active');

      const d = await open(bankId);
      const r2 = await d.tool('card_freeze', {
        reason: 'temporary_freeze',
        card_kind: 'debit'
      });
      d.agent(r2.say);
      d.user(bankId === 'harbor' ? 'no' : 'hayır');
      const x = await d.tool('confirm_pending_action', { approved: false });
      expect(x.status).toBe('cancelled');
      expect(x.not_done).toBe(true);
      expect(x.say).toBeTruthy();
    }));

  it('"which card?" is a question, never an error', () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId);
      const r = await c.tool('card_freeze', { reason: 'lost' });
      expect(r.status).toBe('needs_input');
      expect(r.error).toBeUndefined();
      expect(r.ask).toContain('****');
    }));

  it('policy escalation is a real handoff: one line, call state closed, no tool runs after it', () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId, 1); // the pack's flagged customer
      const r = await c.tool('card_freeze', { reason: 'lost' });
      expect(r.status).toBe('escalated');
      expect(r.phase).toBe('handoff');
      expect(r.not_done).toBe(true);
      expect(r.hangup).toBe(true);
      expect(r.then).toBe('hangup');
      expect(r.say_mode).toBe('verbatim');
      expect(r.handoff.status).toBe('transferred');
      expect(c.call.handoff?.reason).toBe('policy_escalation');
      expect(c.call.outcome).toBe('handoff');

      // The model keeps going (second handoff, another lookup): the platform refuses quietly, without "error".
      for (const [name, args] of [
        ['human_handoff', { reason: 'policy_escalation', summary: 'x' }],
        ['get_balance_spending', {}]
      ] as const) {
        const again = await c.tool(name, args);
        expect(again.status).toBe('call_closed');
        expect(again.error).toBeUndefined();
        expect(again.hangup).toBe(true);
      }
      // "Sizi aktarıyorum" is now true, so the speech check does not "correct" it.
      expect(c.agent(r.say).correction).toBeUndefined();
    }));

  it('customer-requested handoff closes the AI leg with the tool line', () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId);
      const r = await c.tool('human_handoff', {
        reason: 'customer_request',
        summary: 'wants a person'
      });
      expect(r.status).toBe('transferred');
      expect(r.phase).toBe('handoff');
      expect(r.say_mode).toBe('verbatim');
      expect(r.hangup).toBe(true);
      expect((await c.tool('card_freeze', { reason: 'lost' })).status).toBe('call_closed');
    }));

  it('a new read-back replaces the old one: yes can only mean the latest', () =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId);
      const a = await c.tool('card_freeze', {
        reason: 'lost',
        card_kind: 'credit'
      });
      // Same model turn: the second change is not parked next to the first.
      const debit = { reason: 'temporary_freeze', card_kind: 'debit' };
      const same = await c.tool('card_freeze', debit);
      expect(same.status).toBe('one_at_a_time');
      expect(same.confirmation_id).toBe(a.confirmation_id);
      expect(same.say).toContain(a.card.spoken);
      c.agent(a.say);
      c.user(
        bankId === 'harbor'
          ? 'not that one, the debit card, just freeze it'
          : 'o değil, banka kartımı geçici kapatın'
      );
      const b = await c.tool('card_freeze', debit);
      expect(b.status).toBe('awaiting_confirmation');
      c.agent(b.say);
      c.user(bankId === 'harbor' ? 'yes' : 'evet');
      const x = await c.tool('confirm_pending_action', { approved: true });
      expect(x.status).toBe('done');
      expect(await cardStatus(c, a.card.lines[0].value.slice(-4))).toBe('active');
      expect(await cardStatus(c, b.card.lines[0].value.slice(-4))).toBe('frozen');
    }));
});

describe('transfer lookup: code decides whether the transfer is identified', () => {
  it('several transfers: the result carries the question, one rail narrows it to one', () =>
    withIsolatedRuntime(async () => {
      const c = await open('harbor');
      const all = await c.tool('get_transfer_status', {});
      expect(all.match).toBe('multiple');
      expect(all.ask).toContain('Bayview Property Mgmt');
      const wire = await c.tool('get_transfer_status', { rail: 'WIRE' });
      expect(wire.match).toBe('single');
      expect(wire.transfers[0].counterparty).toBe('Bayview Property Mgmt');
      expect(wire.transfers[0].status).toBe('held_for_review');
      expect(wire.transfers[0].expected).toBeUndefined();
    }));

  it("the rail comes from the customer's own words even when the model passes no filter", () =>
    withIsolatedRuntime(async () => {
      const c = await open('harbor');
      c.user("I sent a wire last week and the recipient says it hasn't arrived");
      const r = await c.tool('get_transfer_status', {});
      expect(r.match).toBe('single');
      expect(r.transfers[0].counterparty).toBe('Bayview Property Mgmt');
    }));
});

describe('stacks that post the agent line late (ElevenLabs)', () => {
  it('a customer yes well after the read-back request confirms even without an agent transcript', () =>
    withIsolatedRuntime(async () => {
      const before = confirmGate.readbackMinMs;
      confirmGate.readbackMinMs = 60;
      try {
        const c = await open('harbor');
        const r = await c.tool('card_freeze', { reason: 'lost', card_kind: 'credit' });
        c.user('I lost it at the mall'); // late STT of the request: too early to be an answer
        expect((await c.tool('confirm_pending_action', { approved: true })).status).toBe(
          'awaiting_confirmation'
        );
        await new Promise((res) => setTimeout(res, 90));
        c.user('Yes, go ahead');
        expect((await c.tool('confirm_pending_action', { approved: true })).status).toBe('done');
        expect(await cardStatus(c, r.card.lines[0].value.slice(-4))).toBe('blocked_lost');
      } finally {
        confirmGate.readbackMinMs = before;
      }
    }));

  it('a model that retries confirm in the same breath is refused at once, without waiting', () =>
    withIsolatedRuntime(async () => {
      const wait = confirmGate.waitMs;
      confirmGate.waitMs = 2000;
      try {
        const c = await open('harbor');
        await c.tool('card_freeze', { reason: 'lost', card_kind: 'credit' });
        const t0 = Date.now();
        for (let i = 0; i < 4; i++)
          expect((await c.tool('confirm_pending_action', { approved: true })).status).toBe(
            'awaiting_confirmation'
          );
        expect(Date.now() - t0).toBeLessThan(1500);
      } finally {
        confirmGate.waitMs = wait;
      }
    }));

  it('a handoff right after the read-back (model reading "awaiting" as a failure) returns the read-back', () =>
    withIsolatedRuntime(async () => {
      const c = await open('harbor');
      const r = await c.tool('card_freeze', { reason: 'lost', card_kind: 'credit' });
      const h = await c.tool('human_handoff', {
        reason: 'out_of_scope',
        summary: 'issue blocking card'
      });
      expect(h.status).toBe('awaiting_confirmation');
      expect(h.say).toContain(r.card.spoken);
      expect(c.call.handoff).toBeUndefined();
      // once the customer has spoken, asking for a person works as always
      c.agent(r.say);
      c.user('I want to talk to a person');
      const h2 = await c.tool('human_handoff', { reason: 'customer_request', summary: 'asked' });
      expect(h2.status).toBe('transferred');
    }));
});

describe('a card identifier is not consent', () => {
  it('"9031 ile biten" after the read-back does not release the change; "evet" does', () =>
    withIsolatedRuntime(async () => {
      const c = await open('bogazici');
      const r = await c.tool('card_freeze', { reason: 'lost', card_kind: 'credit' });
      const last4 = r.card.lines[0].value.slice(-4);
      c.agent(r.say);
      c.user(`${last4} ile biten`);
      const x = await c.tool('confirm_pending_action', { approved: true });
      expect(x.status).toBe('awaiting_confirmation');
      expect(x.not_done).toBe(true);
      expect(await cardStatus(c, last4)).toBe('active');
      // asked twice more: still nothing without a yes
      expect((await c.tool('confirm_pending_action', { approved: true })).status).toBe(
        'awaiting_confirmation'
      );
      c.agent(x.say);
      c.user('evet');
      c.user('teşekkürler');
      expect((await c.tool('confirm_pending_action', { approved: true })).status).toBe('done');
      expect(await cardStatus(c, last4)).toBe('blocked_lost');
    }));
});

describe('sandbox reset', () => {
  it('restores the seeded ledger and drops open read-backs, without a restart', () =>
    withIsolatedRuntime(async () => {
      const c = await open('bogazici');
      const r = await c.tool('card_freeze', { reason: 'lost', card_kind: 'credit' });
      const last4 = r.card.lines[0].value.slice(-4);
      c.agent(r.say);
      c.user('evet');
      await c.tool('confirm_pending_action', { approved: true });
      expect(await cardStatus(c, last4)).toBe('blocked_lost');
      const before = (await c.adapter.listCards(c.customer.id)).length;
      const again = await c.tool('card_freeze', { reason: 'temporary_freeze', card_kind: 'debit' });
      expect(again.status).toBe('awaiting_confirmation');

      const out = resetSandbox(['bogazici']);
      expect(out.reset).toEqual(['bogazici']);
      const fresh = await getAdapter('bogazici').listCards(c.customer.id);
      expect(fresh.find((x) => x.last4 === last4)?.status).toBe('active');
      expect(fresh.length).toBeLessThan(before); // the replacement card is gone
      expect(c.call.phase).toBe('open');
      expect((await c.tool('confirm_pending_action', { approved: true })).status).toBe(
        'nothing_pending'
      );
    }));
});

describe('transfer lookup: the amount the customer said identifies the transfer', () => {
  it('amountsSaid reads spoken amounts', () => {
    expect(amountsSaid(["15 bin liralık EFT'im nerede"])).toContain(15000);
    expect(amountsSaid(['15.000 lira gönderdim'])).toContain(15000);
    expect(amountsSaid(['I sent 2,400 dollars'])).toContain(2400);
  });
  it('one transfer of that amount: single match, no "which one?"', () =>
    withIsolatedRuntime(async () => {
      const c = await open('bogazici');
      const all = await c.tool('get_transfer_status', {});
      expect(all.match).toBe('multiple');
      const amounts = (await c.adapter.listTransfers(c.customer.id)).map((x) => x.amount.amount);
      const unique = amounts.find((a) => amounts.filter((b) => b === a).length === 1)!;
      c.user(`${unique} liralık transferim nerede`);
      const one = await c.tool('get_transfer_status', {});
      expect(one.match).toBe('single');
      expect(one.ask).toBeUndefined();
    }));
});

describe('abuse policy steps are counted in code', () => {
  it.each([
    ['bogazici', 'transferred'],
    ['harbor', 'ended']
  ])('%s: redirect, warning, then %s', (bankId, outcome) =>
    withIsolatedRuntime(async () => {
      const c = await open(bankId);
      const args = { reason: 'abusive_caller', summary: 'insults' };
      c.agent('greeting');
      c.user('insult one');
      const first = await c.tool('human_handoff', args);
      expect(first.status).toBe('not_yet');
      expect(first.say_mode).toBe('verbatim');
      c.agent(first.say);
      c.user('insult two');
      const second = await c.tool('human_handoff', args);
      expect(second.status).toBe('not_yet');
      expect(second.say).not.toBe(first.say);
      expect(c.call.phase ?? 'open').toBe('open');
      c.agent(second.say);
      c.user('insult three');
      const third = await c.tool('human_handoff', args);
      expect(third.status).toBe(outcome);
      expect(third.hangup).toBe(true);
    })
  );
});

describe('transfer lookup: a misheard recipient name does not hide the transfer', () => {
  it('"Baby Property Management" on a noisy line still finds the Bayview wire', () =>
    withIsolatedRuntime(async () => {
      const c = await open('harbor');
      c.user('I sent a wire last week to Baby Property Management');
      const r = await c.tool('get_transfer_status', {
        counterparty_hint: 'Baby Property Management'
      });
      expect(r.match).toBe('single');
      expect(r.transfers[0].counterparty).toBe('Bayview Property Mgmt');
      const none = await c.tool('get_transfer_status', { counterparty_hint: 'Zed' });
      expect(none.match).toBe('single'); // rail from the customer's words; the unknown name is flagged
      expect(none.name_heard_not_found).toBe('Zed');
    }));
});

describe('heardConfirmation', () => {
  it.each([
    [['Evet.'], 'tr', 'yes'],
    [['evet evet onaylıyorum'], 'tr', 'yes'],
    [['Tamam, kapatın lütfen'], 'tr', 'yes'],
    [['Hayır'], 'tr', 'no'],
    [['yok istemiyorum, vazgeçtim'], 'tr', 'no'],
    [['o kart değil'], 'tr', 'no'],
    [['bir saniye hangi kart bu'], 'tr', 'unclear'],
    // Persona run: an explicit yes next to a weak "yok" is a yes; a clear refusal still wins.
    [['evet evet onaylıyorum lütfen itiraz açın kartım yok ama ne varsa kapatın'], 'tr', 'yes'],
    [['evet, yok yok iptal edin'], 'tr', 'no'],
    [['evet... hayır dur, vazgeçtim'], 'tr', 'no'],
    [["yes, that's correct, no other cards though"], 'en', 'yes'],
    [['yes... actually no, cancel'], 'en', 'no'],
    [['[DTMF: 1]'], 'tr', 'keypad'],
    [['[DTMF: 2]'], 'en', 'no'],
    [['Yeah, go ahead'], 'en', 'yes'],
    [["No, don't"], 'en', 'no'],
    [['which card is that'], 'en', 'unclear'],
    [[], 'en', 'none']
  ] as const)('%j (%s) -> %s', (said, lang, want) => {
    expect(heardConfirmation([...said], lang)).toBe(want);
  });
});

describe('pointing into a list ("birinci başvurum")', () => {
  it('reads ordinals only from the latest customer utterance', async () => {
    const { ordinalSaid } = await import('@/platform/actions/format');
    expect(ordinalSaid(['birinci başvurumu görmek istiyorum'])).toBe(0);
    expect(ordinalSaid(['ilkini söyler misiniz'])).toBe(0);
    expect(ordinalSaid(['ikincisi hangisiydi'])).toBe(1);
    expect(ordinalSaid(['diğerini anlat'])).toBe(1);
    expect(ordinalSaid(['the second one please'])).toBe(1);
    expect(ordinalSaid(['sonuncuyu söyle'])).toBe(-1);
    expect(ordinalSaid(['birinci başvurum', 'borcumu görmek istiyorum'])).toBeUndefined();
    expect(ordinalSaid(['I sent it last week'])).toBeUndefined();
    expect(ordinalSaid(['bir kartım vardı'])).toBeUndefined();
  });
});

describe('two cards on their way, a topic switch, then "the first one"', () => {
  it('lists both briefly, then resolves the ordinal after the switch', () =>
    withIsolatedRuntime(async () => {
      const c = await open('bogazici');
      // A blocked card adds a replacement shipment next to the renewal already on its way.
      await c.tool('card_freeze', { reason: 'lost', card_kind: 'credit' });
      c.agent('Kartınızı kapatayım mı?');
      c.user('Evet, onaylıyorum.');
      const done = await c.tool('confirm_pending_action', { approved: true });
      expect(done.status).toBe('done');

      c.user('Kart başvurumun durumunu öğrenmek istiyorum.');
      const list = await c.tool('card_delivery', {});
      expect(list.match).toBe('multiple');
      expect(list.shipments).toHaveLength(2);
      expect(list.summary).toContain('iki kart');
      expect(list.shipments[0].position).toBe(1);

      c.user('Önce borcumu görmek istiyorum.');
      await c.tool('card_debt', {});
      c.user('Birinci başvurumu görmek istiyorum.');
      const first = await c.tool('card_delivery', {});
      expect(first.match).toBeUndefined();
      expect(first.shipments).toHaveLength(1);
      expect(first.shipments[0].summary).toBe(list.shipments[0].summary);

      c.user('Peki öbürü?');
      const second = await c.tool('card_delivery', { position: 2 });
      expect(second.shipments[0].summary).toBe(list.shipments[1].summary);
    }));
});
