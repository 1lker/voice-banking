import { z } from 'zod';
import type { Transaction } from '../domain/types';
import { fmtMoney, t, spokenMerchant } from './format';
import type { ActionDef } from './types';

const P = z.object({
  transaction_id: z
    .string()
    .optional()
    .describe('Transaction id from get_balance_spending results, if known'),
  merchant_hint: z.string().optional().describe('Merchant name as the customer said it'),
  amount_hint: z.number().optional().describe('Amount the customer mentioned'),
  reason: z.enum(['unrecognized', 'duplicate', 'not_received', 'wrong_amount', 'other'])
});

interface F {
  tx: Transaction;
  ageDays: number;
  openDisputes: number;
}

const REASON_LABEL: Record<z.infer<typeof P>['reason'], { tr: string; en: string }> = {
  unrecognized: { tr: 'Tanınmayan işlem', en: 'Unrecognized charge' },
  duplicate: { tr: 'Mükerrer işlem', en: 'Duplicate charge' },
  not_received: { tr: 'Ürün/hizmet alınmadı', en: 'Not received' },
  wrong_amount: { tr: 'Yanlış tutar', en: 'Wrong amount' },
  other: { tr: 'Diğer', en: 'Other' }
};

export const disputeCharge: ActionDef<z.infer<typeof P>, F> = {
  name: 'dispute_charge',
  intent: 'dispute_charge',
  description: {
    en: 'Open a dispute for a card charge the customer does not recognise or disagrees with. Find the charge first with get_balance_spending if no id.',
    tr: 'Müşterinin tanımadığı veya itiraz ettiği kart harcaması için itiraz açar.'
  },
  params: P,
  async prepare(ctx, p) {
    const accounts = await ctx.adapter.listAccounts(ctx.customer.id);
    const all = (
      await Promise.all(accounts.map((a) => ctx.adapter.listTransactions(a.id, { days: 365 })))
    ).flat();
    let tx = p.transaction_id ? all.find((x) => x.id === p.transaction_id) : undefined;
    if (!tx) {
      const hint = p.merchant_hint?.toLowerCase();
      const cands = all.filter(
        (x) =>
          x.amount.amount < 0 &&
          (!hint || x.merchant.toLowerCase().includes(hint)) &&
          (!p.amount_hint || Math.abs(Math.abs(x.amount.amount) - p.amount_hint) < 1)
      );
      if (cands.length === 1) tx = cands[0];
      else
        return {
          facts: null as never,
          mutating: true,
          error:
            t(ctx.lang, 'Harcama net değil. Son harcamalar: ', 'Charge unclear. Recent charges: ') +
            all
              .filter((x) => x.amount.amount < 0)
              .slice(0, 6)
              .map(
                (x) =>
                  `${x.id} ${spokenMerchant(x.merchant, ctx.lang)} ${fmtMoney(x.amount, ctx.lang)}`
              )
              .join('; ')
        };
    }
    const disputes = await ctx.adapter.listDisputes();
    const facts: F = {
      tx,
      ageDays: Math.floor((Date.now() - new Date(tx.postedAt).getTime()) / 86400000),
      openDisputes: disputes.filter(
        (d) =>
          d.customerId === ctx.customer.id &&
          ['open', 'investigating', 'provisional_credit'].includes(d.status)
      ).length
    };
    const amt = { ...tx.amount, amount: Math.abs(tx.amount.amount) };
    return {
      facts,
      mutating: true,
      card: {
        title: t(ctx.lang, 'Harcamaya itiraz', 'Dispute charge'),
        lines: [
          { label: t(ctx.lang, 'İşyeri', 'Merchant'), value: tx.merchant },
          {
            label: t(ctx.lang, 'Tutar', 'Amount'),
            value: fmtMoney(amt, ctx.lang)
          },
          {
            label: t(ctx.lang, 'Tarih', 'Date'),
            value: new Date(tx.postedAt).toLocaleString(ctx.lang === 'tr' ? 'tr-TR' : 'en-US')
          },
          {
            label: t(ctx.lang, 'Neden', 'Reason'),
            value: REASON_LABEL[p.reason][ctx.lang === 'tr' ? 'tr' : 'en']
          }
        ],
        readback: t(
          ctx.lang,
          `${spokenMerchant(tx.merchant, 'tr')} işyerinden ${fmtMoney(amt, 'tr')} tutarındaki harcamaya itiraz açıyorum. Onaylıyor musunuz?`,
          `I'll dispute the ${fmtMoney(amt, 'en')} charge from ${spokenMerchant(tx.merchant, 'en')}. Do you confirm?`
        )
      }
    };
  },
  policy(ctx, p, f) {
    const pol = ctx.bank.policy.dispute;
    const rules = [
      {
        id: 'dispute.within_window',
        passed: f.ageDays <= pol.maxAgeDays,
        detail: `${f.ageDays}d old, window ${pol.maxAgeDays}d`
      },
      {
        id: 'dispute.max_open',
        passed: f.openDisputes < pol.maxOpenDisputesPerCustomer,
        detail: `${f.openDisputes} open, max ${pol.maxOpenDisputesPerCustomer}`
      },
      {
        id: 'dispute.is_debit',
        passed: f.tx.amount.amount < 0,
        detail: 'only debits can be disputed'
      }
    ];
    if (!rules[0].passed || !rules[2].passed)
      return {
        decision: 'deny',
        rules,
        reason: 'Outside dispute window or not a debit'
      };
    if (!rules[1].passed) return { decision: 'escalate', rules, reason: 'Too many open disputes' };
    return { decision: 'confirm', rules };
  },
  async execute(ctx, p, f) {
    const dispute = await ctx.adapter.createDispute({
      customerId: ctx.customer.id,
      transactionId: f.tx.id,
      reason: p.reason,
      amount: { ...f.tx.amount, amount: Math.abs(f.tx.amount.amount) },
      callId: ctx.callId
    });
    // Hand off to the back-office dispute agent (async, visible in console).
    const { runDisputeAgent } = await import('../ops/dispute-agent');
    void runDisputeAgent(ctx.bank.id, dispute.id);
    return {
      ok: true,
      disputeId: dispute.id,
      next: t(
        ctx.lang,
        'İtiraz açıldı, arka ofis ajanı inceliyor. Sonuç SMS ile bildirilecek.',
        'Dispute opened; the back-office agent is reviewing it. The customer gets an SMS with the outcome.'
      )
    };
  },
  outcome(ctx, _p, f) {
    const amt = fmtMoney({ ...f.tx.amount, amount: Math.abs(f.tx.amount.amount) }, ctx.lang);
    return t(
      ctx.lang,
      `Tamam, ${spokenMerchant(f.tx.merchant, 'tr')} işyerindeki ${amt} tutarındaki harcama için itirazınız açıldı. İnceleme sonucu size SMS ile bildirilecek. Başka bir konuda yardımcı olabilir miyim?`,
      `Done: your dispute for the ${amt} charge from ${spokenMerchant(f.tx.merchant, 'en')} is open. You'll get a text message with the outcome of the review. Is there anything else I can help you with?`
    );
  }
};
