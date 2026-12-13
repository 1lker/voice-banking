import { runDisputeAgent } from '@/platform/ops/dispute-agent';
import { getActiveBank, getAdapter } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/**
 * Back-office entry point without a call (e.g. a dispute filed in the app or by
 * email). Picks the demo customer's most suspicious charge, or the one given.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const bank = getActiveBank();
  const adapter = getAdapter(bank.id);
  const customerId = body.customerId ?? bank.demoCustomers[0].id;
  const accounts = await adapter.listAccounts(customerId);
  const txs = (
    await Promise.all(accounts.map((a) => adapter.listTransactions(a.id, { days: 60 })))
  ).flat();
  const tx = body.transactionId
    ? txs.find((t) => t.id === body.transactionId)
    : (txs.find((t) => t.amount.amount < 0 && /\*/.test(t.merchant)) ??
      txs.find((t) => t.amount.amount < 0));
  if (!tx) return Response.json({ error: 'no transaction' }, { status: 404 });
  const d = await adapter.createDispute({
    customerId,
    transactionId: tx.id,
    reason: 'unrecognized',
    amount: { ...tx.amount, amount: Math.abs(tx.amount.amount) }
  });
  void runDisputeAgent(bank.id, d.id);
  return Response.json({ dispute: d });
}
