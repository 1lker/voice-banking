/** Outbound collections mode: pre-dial compliance, verification gate, policy limits, core write-back. */
import { describe, expect, it } from 'vitest';
import { addDays, atLocalTime, localClock } from '@/platform/collections/compliance';
import { collectionsBoard, declineJob, placeOutbound } from '@/platform/collections/outbound';
import { endCall, startCall } from '@/platform/runtime/calls';
import { handleToolCall, resolveConfirmation } from '@/platform/runtime/orchestrator';
import { getAdapter, rt, withIsolatedRuntime } from '@/platform/runtime/state';

const TR = { bankId: 'bogazici', customerId: '10773405', dnc: '10811220', tz: 'Europe/Istanbul' };
const US = {
  bankId: 'harbor',
  customerId: 'P-000552907',
  capped: 'P-000610455',
  tz: 'America/Chicago'
};
const midday = (tz: string) => atLocalTime('14:00', tz);

async function answer(bankId: string, customerId: string, utterances: string[] = []) {
  const job = await placeOutbound({
    bankId,
    customerId,
    at: midday(bankId === 'harbor' ? US.tz : TR.tz)
  });
  expect(job.status).toBe('ringing');
  const s = await startCall({ outboundId: job.id, channel: 'phone', mode: 'hands-free' });
  for (const u of utterances)
    s.call.transcript.push({ id: u, role: 'user', text: u, at: new Date().toISOString() });
  return {
    ...s,
    job,
    tool: (name: string, args: unknown = {}) =>
      handleToolCall(s.call.id, name, args) as Promise<any>,
    confirm: (id: string, ok = true) => resolveConfirmation(id, ok, 'voice') as Promise<any>
  };
}

describe('collections: pre-dial compliance', () => {
  it('TR: eligible case is callable, do-not-call case is blocked', () =>
    withIsolatedRuntime(async () => {
      const b = (await collectionsBoard(TR.bankId, { at: midday(TR.tz) }))!;
      const by = (id: string) => b.cases.find((c) => c.case.customerId === id)!;
      expect(by(TR.customerId).callable).toBe(true);
      expect(by(TR.dnc).callable).toBe(false);
      expect(by(TR.dnc).checks.find((c) => c.id === 'contact.do_not_call')!.passed).toBe(false);
    }));

  it('TR: outside the call window the phone never rings', () =>
    withIsolatedRuntime(async () => {
      const job = await placeOutbound({ ...TR, at: atLocalTime('22:30', TR.tz) });
      expect(job.status).toBe('blocked');
      expect(job.checks.find((c) => c.id === 'contact.call_window')!.passed).toBe(false);
      const c = await getAdapter(TR.bankId).collections!.getCase(TR.customerId);
      expect(c!.attempts.length).toBe(1); // blocked dial is not an attempt
    }));

  it('US: Reg F 7-in-7 blocks the 8th attempt', () =>
    withIsolatedRuntime(async () => {
      const job = await placeOutbound({
        bankId: US.bankId,
        customerId: US.capped,
        at: midday(US.tz)
      });
      expect(job.status).toBe('blocked');
      expect(job.checks.find((c) => c.id === 'contact.frequency')!.passed).toBe(false);
    }));

  it('declined call logs NO_ANSWER to the core', () =>
    withIsolatedRuntime(async () => {
      const job = await placeOutbound({ ...TR, at: midday(TR.tz) });
      await declineJob(job.id);
      const d = await getAdapter(TR.bankId).collections!.listDispositions();
      expect(d[0].code).toBe('NO_ANSWER');
    }));
});

describe('collections: call', () => {
  it('uses the collections tool set and a no-disclosure opening', () =>
    withIsolatedRuntime(async () => {
      const c = await answer(TR.bankId, TR.customerId);
      const names = c.tools.map((t) => t.name);
      expect(names).toContain('verify_right_party');
      expect(names).toContain('arrange_payment');
      expect(names).not.toContain('card_freeze');
      expect(names).not.toContain('lookup_intent');
      expect(c.instructions).toContain('Do NOT mention the debt');
      expect(c.call.purpose).toBe('collections');
    }));

  it('TR: no debt details before verification; promise-to-pay within limits is saved to the core', () =>
    withIsolatedRuntime(async () => {
      const c = await answer(TR.bankId, TR.customerId);
      expect((await c.tool('get_overdue_balance')).status).toBe('denied');
      expect((await c.tool('verify_right_party', { year_of_birth: '1990' })).verified).toBe(false);
      expect((await c.tool('verify_right_party', { year_of_birth: '1988' })).verified).toBe(true);
      const bal = await c.tool('get_overdue_balance');
      expect(bal.overdue_amount).toBe(8450);
      const today = localClock(new Date(), TR.tz).date;
      const late = await c.tool('arrange_payment', {
        type: 'promise_to_pay',
        pay_by_date: addDays(today, 30)
      });
      expect(late.status).toBe('denied');
      const low = await c.tool('arrange_payment', {
        type: 'promise_to_pay',
        pay_by_date: addDays(today, 3),
        amount: 2000
      });
      expect(low.status).toBe('denied');
      const ok = await c.tool('arrange_payment', {
        type: 'promise_to_pay',
        pay_by_date: addDays(today, 5)
      });
      expect(ok.status).toBe('awaiting_confirmation');
      expect((await c.confirm(ok.confirmation_id)).status).toBe('done');
      const port = getAdapter(TR.bankId).collections!;
      expect((await port.listDispositions())[0].code).toBe('PROMISE_TO_PAY');
      const raw = (await port.rawCase(TR.customerId)) as { TAAHHUTLER: unknown[] };
      expect(raw.TAAHHUTLER.length).toBe(1);
      endCall(c.call.id);
      expect(c.call.outcome).toBe('resolved');
      await new Promise((r) => setTimeout(r, 0));
      expect(rt().outbound.find((j) => j.id === c.job.id)!.status).toBe('completed');
      // An active arrangement blocks the next dial.
      const again = await placeOutbound({ ...TR, at: midday(TR.tz) });
      expect(again.status).toBe('blocked');
    }));

  it('US: installment plan must be one of the offered lengths', () =>
    withIsolatedRuntime(async () => {
      const c = await answer(US.bankId, US.customerId);
      await c.tool('verify_right_party', { year_of_birth: '1986' });
      const today = localClock(new Date(), US.tz).date;
      const bad = await c.tool('arrange_payment', {
        type: 'installment_plan',
        installments: 12,
        pay_by_date: addDays(today, 7)
      });
      expect(bad.status).toBe('denied');
      const ok = await c.tool('arrange_payment', {
        type: 'installment_plan',
        installments: 6,
        pay_by_date: addDays(today, 7)
      });
      expect(ok.status).toBe('awaiting_confirmation');
      expect(ok.readback).toContain('6 monthly payments');
      expect((await c.confirm(ok.confirmation_id)).status).toBe('done');
    }));

  it('US: cease-contact request puts the case on do-not-call', () =>
    withIsolatedRuntime(async () => {
      const c = await answer(US.bankId, US.customerId, [
        'please stop calling me, talk to my lawyer'
      ]);
      const r = await c.tool('log_disposition', {
        code: 'CEASE_CONTACT',
        note: 'Asked to stop calls'
      });
      expect(r.logged).toBe('CEASE_CONTACT');
      endCall(c.call.id);
      const again = await placeOutbound({ ...US, at: midday(US.tz) });
      expect(again.checks.find((x) => x.id === 'contact.do_not_call')!.passed).toBe(false);
    }));

  it('a call that ends without an outcome still logs one', () =>
    withIsolatedRuntime(async () => {
      const c = await answer(TR.bankId, TR.customerId);
      endCall(c.call.id);
      await new Promise((r) => setTimeout(r, 0));
      const d = await getAdapter(TR.bankId).collections!.listDispositions();
      expect(d[0].code).toBe('NO_OUTCOME');
    }));
});

describe('collections: demo reset', () => {
  it('restores seeded cases after rehearsals', () =>
    withIsolatedRuntime(async () => {
      const job = await placeOutbound({ ...TR, at: midday(TR.tz) });
      await declineJob(job.id);
      const { resetCollections } = await import('@/platform/collections/outbound');
      await resetCollections(TR.bankId);
      const port = getAdapter(TR.bankId).collections!;
      expect((await port.getCase(TR.customerId))!.attempts.length).toBe(1);
      expect((await port.listDispositions()).length).toBe(0);
    }));
});

describe('collections: evening demo window', () => {
  it('at 21:15 Istanbul the Berlin-based TR debtor is dialable and Istanbul ones are not', () =>
    withIsolatedRuntime(async () => {
      const at = atLocalTime('21:15', TR.tz);
      const b = (await collectionsBoard(TR.bankId, { at }))!;
      const by = (id: string) => b.cases.find((c) => c.case.customerId === id)!;
      expect(by('10835517').callable).toBe(true);
      expect(by(TR.customerId).callable).toBe(false);
    }));
});
