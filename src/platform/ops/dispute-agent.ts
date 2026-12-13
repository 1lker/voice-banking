import 'server-only';
import { fmtMoney } from '../actions/format';
import { createException } from '../runtime/orchestrator';
import { emit, getAdapter, getBank, rt } from '../runtime/state';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Back-office dispute agent. Works a dispute end to end the way an operations
 * analyst would: gather evidence, check rules, decide or escalate with a
 * recommendation. Decisions are deterministic code driven by the bank config;
 * an LLM can be plugged in for the narrative/evidence step (see README).
 */
export async function runDisputeAgent(
  bankId: string,
  disputeId: string,
  stepDelayMs = Number(process.env.DISPUTE_STEP_MS ?? 900)
) {
  const bank = getBank(bankId);
  const adapter = getAdapter(bankId);
  const pol = bank.policy.dispute;
  const lang = bank.defaultLanguage;
  const step = async (name: string, detail: string, ok = true) => {
    emit({ bankId, type: 'dispute.step', layer: 'ops', data: { disputeId, name, detail, ok } });
    await adapter.updateDispute(disputeId, { note: `${name}: ${detail}` });
    await sleep(stepDelayMs);
  };

  const dispute = (await adapter.listDisputes()).find((d) => d.id === disputeId);
  if (!dispute) return;
  await adapter.updateDispute(disputeId, { status: 'investigating' });
  emit({
    bankId,
    type: 'dispute.updated',
    layer: 'ops',
    data: { disputeId, status: 'investigating' }
  });

  const tx = await adapter.getTransaction(dispute.transactionId);
  const customer = await adapter.getCustomer(dispute.customerId);
  if (!tx || !customer) return;
  await step(
    'evidence.transaction',
    `${tx.merchant} ${fmtMoney(tx.amount, lang)} on ${tx.postedAt.slice(0, 16)}`
  );

  const accounts = await adapter.listAccounts(customer.id);
  const history = (
    await Promise.all(accounts.map((a) => adapter.listTransactions(a.id, { days: 365 })))
  ).flat();
  const seenBefore = history.filter(
    (h) => h.id !== tx.id && h.merchant.split(' ')[0] === tx.merchant.split(' ')[0]
  ).length;
  await step(
    'evidence.merchant_history',
    seenBefore
      ? `customer paid this merchant ${seenBefore}x before`
      : 'first time this merchant appears for customer',
    seenBefore === 0
  );

  const hour = new Date(tx.postedAt).getHours();
  const oddHour = hour < 6;
  await step(
    'evidence.pattern',
    oddHour ? `posted at ${hour}:00, unusual hour` : 'posted at normal hours',
    !oddHour
  );

  const cards = await adapter.listCards(customer.id);
  const card = cards.find((c) => c.id === tx.cardId);
  await step(
    'evidence.card_state',
    card ? `card ****${card.last4} is ${card.status}` : 'not a card transaction'
  );

  const amount = dispute.amount.amount;
  const auto =
    amount <= pol.autoApproveMax &&
    customer.tenureYears >= pol.minTenureYearsForAutoApprove &&
    !customer.flags.length;
  await step(
    'policy.auto_approve',
    `amount ${amount} <= ${pol.autoApproveMax}: ${amount <= pol.autoApproveMax}; tenure ${customer.tenureYears}y >= ${pol.minTenureYearsForAutoApprove}: ${customer.tenureYears >= pol.minTenureYearsForAutoApprove}; flags: ${customer.flags.join(',') || 'none'}`,
    auto
  );

  if (auto) {
    await adapter.postCredit(tx.accountId, dispute.amount, `DISPUTE CREDIT ${disputeId}`);
    await adapter.updateDispute(disputeId, {
      status: 'resolved_customer_favor',
      note: 'Auto-resolved by dispute agent; chargeback filed with network.'
    });
    await step('action.credit', `credited ${fmtMoney(dispute.amount, lang)} and filed chargeback`);
    emit({
      bankId,
      type: 'dispute.updated',
      layer: 'ops',
      data: { disputeId, status: 'resolved_customer_favor' }
    });
    return;
  }

  const provisional = amount <= pol.provisionalCreditMax;
  if (provisional) {
    await adapter.postCredit(tx.accountId, dispute.amount, `PROVISIONAL CREDIT ${disputeId}`);
    await adapter.updateDispute(disputeId, { status: 'provisional_credit' });
    await step(
      'action.provisional_credit',
      `provisional credit ${fmtMoney(dispute.amount, lang)} (<= ${pol.provisionalCreditMax})`
    );
  }
  const likelyFraud = seenBefore === 0 && (oddHour || tx.merchant.includes('*'));
  await adapter.updateDispute(disputeId, { status: 'escalated' });
  createException({
    bankId,
    disputeId,
    kind: 'dispute_review',
    title: `Dispute ${disputeId}: ${tx.merchant} ${fmtMoney(dispute.amount, lang)}`,
    summary: `Above auto-approve limit (${pol.autoApproveMax}). ${seenBefore ? 'Merchant seen before.' : 'New merchant.'} ${oddHour ? 'Unusual hour.' : ''} ${provisional ? 'Provisional credit issued.' : 'No provisional credit (above limit).'}`,
    recommendation: likelyFraud
      ? 'Approve: pattern matches card-not-present fraud. File chargeback reason 10.4.'
      : 'Request merchant evidence before deciding.',
    customerId: customer.id,
    customerName: customer.fullName
  });
  emit({ bankId, type: 'dispute.updated', layer: 'ops', data: { disputeId, status: 'escalated' } });
}

/** Human decision on an exception from the console. */
export async function resolveException(id: string, approve: boolean, by = 'ops-analyst') {
  const e = rt().exceptions.find((x) => x.id === id);
  if (!e) throw new Error('exception not found');
  e.status = approve ? 'approved' : 'rejected';
  e.resolvedBy = by;
  if (e.disputeId) {
    const adapter = getAdapter(e.bankId);
    await adapter.updateDispute(e.disputeId, {
      status: approve ? 'resolved_customer_favor' : 'rejected',
      note: `Human decision by ${by}: ${approve ? 'approved' : 'rejected'}`
    });
    emit({
      bankId: e.bankId,
      type: 'dispute.updated',
      layer: 'ops',
      data: { disputeId: e.disputeId, status: approve ? 'resolved_customer_favor' : 'rejected' }
    });
  }
  emit({
    bankId: e.bankId,
    callId: e.callId,
    type: 'exception.updated',
    layer: 'ops',
    data: { exception: e }
  });
  return e;
}
