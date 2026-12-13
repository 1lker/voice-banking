import { z } from 'zod';
import { fmtMoney } from './format';
import type { ActionDef } from './types';

const P = z.object({
  days: z.number().int().min(1).max(90).optional().describe('Look-back window, default 30'),
  category: z.string().optional().describe('Spending category filter, e.g. groceries / market')
});

export const balanceSpending: ActionDef<z.infer<typeof P>, null> = {
  name: 'get_balance_spending',
  intent: 'balance_spending',
  description: {
    en: 'Get account balances, recent transactions (with ids) and spending by category. Use for balance questions, spending questions, and to find a charge before disputing it.',
    tr: 'Bakiyeleri, son hareketleri (id ile) ve kategori bazında harcamayı getirir.'
  },
  params: P,
  async prepare() {
    return { facts: null, mutating: false };
  },
  policy() {
    return {
      decision: 'allow',
      rules: [
        {
          id: 'read_only',
          passed: true,
          detail: 'read-only, caller is account owner'
        }
      ]
    };
  },
  async execute(ctx, p) {
    const days = p.days ?? 30;
    const accounts = await ctx.adapter.listAccounts(ctx.customer.id);
    const txs = (
      await Promise.all(accounts.map((a) => ctx.adapter.listTransactions(a.id, { days })))
    )
      .flat()
      .sort((a, b) => b.postedAt.localeCompare(a.postedAt));
    const spend: Record<string, number> = {};
    for (const x of txs)
      if (x.amount.amount < 0) spend[x.category] = (spend[x.category] ?? 0) + -x.amount.amount;
    const filtered = p.category
      ? txs.filter((x) => x.category.toLowerCase().includes(p.category!.toLowerCase()))
      : txs;
    return {
      accounts: accounts.map((a) => ({
        label: a.label,
        type: a.type,
        balance: fmtMoney(a.balance, ctx.lang),
        available: fmtMoney(a.available, ctx.lang)
      })),
      spendingByCategory: Object.fromEntries(
        Object.entries(spend)
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => [k, fmtMoney({ amount: v, currency: ctx.bank.currency }, ctx.lang)])
      ),
      recentTransactions: filtered.slice(0, 10).map((x) => ({
        id: x.id,
        date: x.postedAt.slice(0, 10),
        merchant: x.merchant,
        category: x.category,
        amount: fmtMoney(x.amount, ctx.lang),
        feeCode: x.feeCode
      }))
    };
  }
};
