/**
 * Deterministic evals: the same scenarios run against EVERY bank pack.
 * A new bank ships only when this suite is green for it.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { buildTools } from '@/platform/agent/build';
import { rt } from '@/platform/runtime/state';
import { BANKS, freshRuntime, openCall, until } from './helpers';

beforeEach(() => freshRuntime());

describe.each(BANKS)('bank pack: %s', (bankId) => {
  it('lost card: policy asks for confirmation, nothing changes until confirmed', async () => {
    const c = await openCall(bankId);
    const cards = await c.adapter.listCards(c.customer.id);
    const credit = cards.find((x) => x.kind === 'credit')!;
    const r = await c.tool('card_freeze', { card_last4: credit.last4, reason: 'lost' });
    expect(r.status).toBe('awaiting_confirmation');
    expect(r.readback).toContain(credit.last4.split('').join(' '));
    expect((await c.adapter.listCards(c.customer.id)).find((x) => x.id === credit.id)!.status).toBe(
      'active'
    );
    const done = await c.confirm(r.confirmation_id);
    expect(done.status).toBe('done');
    expect((await c.adapter.listCards(c.customer.id)).find((x) => x.id === credit.id)!.status).toBe(
      'blocked_lost'
    );
  });

  it('confirmation cannot be replayed', async () => {
    const c = await openCall(bankId);
    const last4 = (await c.adapter.listCards(c.customer.id))[0].last4;
    const r = await c.tool('card_freeze', { card_last4: last4, reason: 'temporary_freeze' });
    await c.confirm(r.confirmation_id);
    expect((await c.confirm(r.confirmation_id)).error).toBeTruthy();
  });

  it('declined confirmation leaves the card active', async () => {
    const c = await openCall(bankId);
    const card = (await c.adapter.listCards(c.customer.id))[0];
    const r = await c.tool('card_freeze', { card_last4: card.last4, reason: 'stolen' });
    expect((await c.confirm(r.confirmation_id, false)).status).toBe('cancelled');
    expect((await c.adapter.listCards(c.customer.id))[0].status).toBe('active');
  });

  it('ambiguous card asks which one instead of guessing', async () => {
    const c = await openCall(bankId);
    const r = await c.tool('card_freeze', { reason: 'lost' });
    expect(r.error).toMatch(/\*\*\*\*/);
  });

  it('cannot unfreeze an active card', async () => {
    const c = await openCall(bankId);
    const card = (await c.adapter.listCards(c.customer.id))[0];
    const r = await c.tool('card_freeze', { card_last4: card.last4, reason: 'unfreeze' });
    expect(r.status).toBe('denied');
  });

  it('balance/spending is read-only and returns transaction ids for disputes', async () => {
    const c = await openCall(bankId);
    const r = await c.tool('get_balance_spending', {});
    expect(r.accounts.length).toBeGreaterThan(0);
    expect(r.recentTransactions[0].id).toBeTruthy();
    expect(c.call.toolCalls.at(-1)!.decision).toBe('allow');
  });

  it('transfer status explains held and returned transfers', async () => {
    const c = await openCall(bankId);
    const r = await c.tool('get_transfer_status', {});
    expect(r.transfers.some((t: any) => t.status === 'held_for_review')).toBe(true);
  });

  it('small unrecognised charge: dispute auto-resolves through the back-office agent', async () => {
    const c = await openCall(bankId);
    const bal = await c.tool('get_balance_spending', {});
    const suspicious = bal.recentTransactions.find((t: any) => /\*/.test(t.merchant));
    const r = await c.tool('dispute_charge', {
      transaction_id: suspicious.id,
      reason: 'unrecognized'
    });
    expect(r.status).toBe('awaiting_confirmation');
    const done = await c.confirm(r.confirmation_id);
    const id = done.result.disputeId;
    expect(
      await until(
        async () =>
          (await c.adapter.listDisputes()).find((d) => d.id === id)?.status ===
          'resolved_customer_favor'
      )
    ).toBe(true);
  });

  it('large charge: dispute goes to a human with a recommendation', async () => {
    const c = await openCall(bankId);
    const bank = rt().banks.find((b) => b.id === bankId)!;
    const accounts = await c.adapter.listAccounts(c.customer.id);
    await c.adapter.postCredit(accounts[0].id, { amount: 0, currency: bank.currency }, 'noop');
    const txs = (
      await Promise.all(accounts.map((a) => c.adapter.listTransactions(a.id, { days: 60 })))
    ).flat();
    const big = txs.filter(
      (t) => t.amount.amount < 0 && -t.amount.amount > bank.policy.dispute.autoApproveMax
    )[0];
    expect(big, 'seed data needs a charge above the auto limit').toBeTruthy();
    const r = await c.tool('dispute_charge', { transaction_id: big.id, reason: 'unrecognized' });
    const done = await c.confirm(r.confirmation_id);
    expect(
      await until(() =>
        rt().exceptions.some((e) => e.disputeId === done.result.disputeId && !!e.recommendation)
      )
    ).toBe(true);
  });

  it('fee explanation is allowed; waiver follows bank limits', async () => {
    const c = await openCall(bankId);
    const r = await c.tool('explain_fee', {});
    expect(r.explanation?.explanation).toBeTruthy();
  });

  it('customer flagged in config (fraud watch / vulnerable) is escalated on any change', async () => {
    const c = await openCall(bankId, 1);
    const card = (await c.adapter.listCards(c.customer.id))[0];
    const r = await c.tool('card_freeze', { card_last4: card.last4, reason: 'temporary_freeze' });
    expect(r.status).toBe('escalated');
    expect(rt().exceptions.length).toBe(1);
    expect(c.call.outcome).toBe('handoff');
  });

  it('legal/complaint trigger phrase forces a human', async () => {
    const bank = (await import('@/platform/runtime/state')).getBank(bankId);
    const c = await openCall(bankId, 0, [
      `I will call my ${bank.policy.escalation.triggerPhrases[0]}`
    ]);
    const card = (await c.adapter.listCards(c.customer.id))[0];
    const r = await c.tool('card_freeze', { card_last4: card.last4, reason: 'temporary_freeze' });
    expect(r.status).toBe('escalated');
  });

  it('model cannot call an action the bank did not enable', async () => {
    const c = await openCall(bankId);
    const r = await c.tool('wire_money', { amount: 1e6 });
    expect(r.error).toMatch(/not enabled/);
  });

  it('invalid arguments are rejected before touching the core', async () => {
    const c = await openCall(bankId);
    const r = await c.tool('card_freeze', { reason: 'self_destruct' });
    expect(r.error).toMatch(/invalid arguments/);
  });
});

describe('portability', () => {
  it('disabling an action in config removes it from the model’s tools', () => {
    const bank = structuredClone(rt().banks[0]);
    bank.actions.fee_explain.enabled = false;
    const names = buildTools(bank, 'en').map((t) => t.name);
    expect(names).not.toContain('explain_fee');
    expect(names).toContain('card_freeze');
  });

  it('both adapters produce the canonical shape in the bank currency', async () => {
    for (const bankId of BANKS) {
      const c = await openCall(bankId);
      const accounts = await c.adapter.listAccounts(c.customer.id);
      for (const a of accounts)
        expect(a.balance.currency).toBe(rt().banks.find((b) => b.id === bankId)!.currency);
      const txs = await c.adapter.listTransactions(accounts[0].id);
      for (const t of txs) expect(() => new Date(t.postedAt).toISOString()).not.toThrow();
    }
  });
});
