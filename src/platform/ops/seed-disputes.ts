import 'server-only';
import { getAdapter, rt } from '../runtime/state';
import { runDisputeAgent } from './dispute-agent';

/**
 * Disputes live in the simulated core (memory), so a restart empties the
 * Dispute agent page. Seed two realistic, clearly labelled demo disputes per
 * bank on boot: one the agent resolves on its own, one it escalates to a human.
 * The demo customer's most suspicious charge (the one the live call disputes)
 * is left alone.
 */
export async function seedDemoDisputes() {
  const r = rt();
  if (r.synthetic) return;
  for (const bank of r.banks) {
    try {
      const adapter = getAdapter(bank.id);
      if ((await adapter.listDisputes()).length) continue;
      const debits = async (customerId: string) => {
        const accounts = await adapter.listAccounts(customerId);
        return (
          (await Promise.all(accounts.map((a) => adapter.listTransactions(a.id, { days: 60 }))))
            .flat()
            // Card purchases only: fees and transfers belong to other demo flows.
            .filter((t) => t.amount.amount < 0 && t.cardId && !t.feeCode)
        );
      };
      const picks: {
        customerId: string;
        reason: 'duplicate' | 'not_received';
        pick: (t: Awaited<ReturnType<typeof debits>>) => (typeof t)[number] | undefined;
      }[] = [
        {
          // Small, familiar merchant: within auto-approve, so the agent closes it alone.
          customerId: bank.demoCustomers[0].id,
          reason: 'duplicate',
          pick: (ts) =>
            ts
              .filter(
                (t) =>
                  !t.merchant.includes('*') &&
                  Math.abs(t.amount.amount) <= bank.policy.dispute.autoApproveMax
              )
              .sort((a, b) => Math.abs(a.amount.amount) - Math.abs(b.amount.amount))[0]
        },
        {
          // Second demo customer (flagged in both packs): always goes to a human reviewer.
          customerId: (bank.demoCustomers[1] ?? bank.demoCustomers[0]).id,
          reason: 'not_received',
          pick: (ts) => ts.sort((a, b) => Math.abs(b.amount.amount) - Math.abs(a.amount.amount))[0]
        }
      ];
      for (const p of picks) {
        const tx = p.pick(await debits(p.customerId));
        if (!tx) continue;
        const d = await adapter.createDispute({
          customerId: p.customerId,
          transactionId: tx.id,
          reason: p.reason,
          amount: { ...tx.amount, amount: Math.abs(tx.amount.amount) },
          seeded: true
        });
        await adapter.updateDispute(d.id, {
          note: 'demo: seeded at startup (disputes are in memory in this prototype)'
        });
        await runDisputeAgent(bank.id, d.id, 0);
      }
    } catch (e) {
      console.warn('[seed-disputes]', bank.id, e);
    }
  }
}
