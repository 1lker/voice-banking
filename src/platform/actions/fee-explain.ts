import { z } from 'zod';
import type { Transaction } from '../domain/types';
import { fmtMoney, t } from './format';
import type { ActionDef } from './types';

const P = z.object({
  fee_code: z.string().optional(),
  transaction_id: z.string().optional(),
  request_waiver: z
    .boolean()
    .optional()
    .describe('True only if the customer explicitly asks for a refund/waiver')
});

interface F {
  fee?: Transaction;
  waivedThisYear: number;
}

export const feeExplain: ActionDef<z.infer<typeof P>, F> = {
  name: 'explain_fee',
  intent: 'fee_explain',
  description: {
    en: 'Explain a fee on the account in plain words, and request a waiver if the customer asks. The bank policy decides if a waiver is allowed.',
    tr: 'Hesaptaki bir ücreti sade dille açıklar; müşteri isterse iade talep eder (karar politikada).'
  },
  params: P,
  async prepare(ctx, p) {
    const accounts = await ctx.adapter.listAccounts(ctx.customer.id);
    const txs = (
      await Promise.all(accounts.map((a) => ctx.adapter.listTransactions(a.id, { days: 90 })))
    ).flat();
    const fee =
      txs.find((x) => x.feeCode && (x.id === p.transaction_id || x.feeCode === p.fee_code)) ??
      (p.fee_code || p.transaction_id ? undefined : txs.find((x) => x.feeCode));
    const card =
      p.request_waiver && fee
        ? {
            title: t(ctx.lang, 'Ücret iadesi', 'Fee refund'),
            lines: [
              { label: t(ctx.lang, 'Ücret', 'Fee'), value: fee.merchant },
              {
                label: t(ctx.lang, 'Tutar', 'Amount'),
                value: fmtMoney({ ...fee.amount, amount: -fee.amount.amount }, ctx.lang)
              }
            ],
            readback: t(
              ctx.lang,
              `${fmtMoney({ ...fee.amount, amount: -fee.amount.amount }, 'tr')} tutarındaki ${fee.merchant} ücretini iade ediyorum. Onaylıyor musunuz?`,
              `I'll refund the ${fmtMoney({ ...fee.amount, amount: -fee.amount.amount }, 'en')} ${fee.merchant}. Confirm?`
            )
          }
        : undefined;
    return { facts: { fee, waivedThisYear: 0 }, mutating: !!p.request_waiver, card };
  },
  policy(ctx, p, f) {
    if (!p.request_waiver)
      return {
        decision: 'allow',
        rules: [{ id: 'read_only', passed: true, detail: 'explanation only' }]
      };
    const def = ctx.bank.fees.find((x) => x.code === f.fee?.feeCode);
    const amount = f.fee ? -f.fee.amount.amount : 0;
    const rules = [
      { id: 'fee.found', passed: !!f.fee, detail: f.fee ? f.fee.id : 'no fee transaction' },
      {
        id: 'fee.waivable',
        passed: !!def?.waivable,
        detail: `${def?.code ?? '?'} waivable=${def?.waivable}`
      },
      {
        id: 'fee.amount_limit',
        passed: amount <= ctx.bank.policy.fees.waiveAmountMax,
        detail: `${amount} <= ${ctx.bank.policy.fees.waiveAmountMax}`
      },
      {
        id: 'fee.yearly_limit',
        passed: f.waivedThisYear < ctx.bank.policy.fees.waiveMaxPerYear,
        detail: `${f.waivedThisYear}/${ctx.bank.policy.fees.waiveMaxPerYear} this year`
      }
    ];
    if (rules.every((r) => r.passed)) return { decision: 'confirm', rules };
    return { decision: 'deny', rules, reason: 'Waiver not allowed by bank policy' };
  },
  async execute(ctx, p, f) {
    const def = ctx.bank.fees.find((x) => x.code === f.fee?.feeCode);
    const explanation = def
      ? {
          code: def.code,
          name: def.name[ctx.lang] ?? def.name.en,
          explanation: def.explanation[ctx.lang] ?? def.explanation.en,
          waivable: def.waivable
        }
      : null;
    if (p.request_waiver && f.fee) {
      await ctx.adapter.postCredit(
        f.fee.accountId,
        { ...f.fee.amount, amount: -f.fee.amount.amount },
        `FEE REFUND ${f.fee.feeCode}`
      );
      return { explanation, waived: true };
    }
    return {
      explanation,
      fee: f.fee
        ? {
            id: f.fee.id,
            amount: fmtMoney(f.fee.amount, ctx.lang),
            date: f.fee.postedAt.slice(0, 10)
          }
        : null,
      allFees: ctx.bank.fees.map((x) => ({ code: x.code, name: x.name[ctx.lang] ?? x.name.en }))
    };
  }
};
