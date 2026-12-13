import { z } from 'zod';
import { fmtMoney, t } from './format';
import type { ActionDef } from './types';

const P = z.object({
  reference: z.string().optional(),
  counterparty_hint: z
    .string()
    .optional()
    .describe('Recipient or sender name the customer mentioned')
});

export const transferStatus: ActionDef<z.infer<typeof P>, null> = {
  name: 'get_transfer_status',
  intent: 'transfer_status',
  description: {
    en: 'Look up the status of a money transfer (EFT/FAST/havale in Turkey, ACH/wire/Zelle in the US): where it is, why it is held or returned, and when it should arrive.',
    tr: 'EFT/FAST/havale veya ACH/wire transferinin durumunu, gecikme nedenini ve tahmini varışını getirir.'
  },
  params: P,
  async prepare() {
    return { facts: null, mutating: false };
  },
  policy() {
    return {
      decision: 'allow',
      rules: [{ id: 'read_only', passed: true, detail: 'read-only lookup' }]
    };
  },
  async execute(ctx, p) {
    let list = await ctx.adapter.listTransfers(ctx.customer.id);
    if (p.reference) list = list.filter((x) => x.reference.includes(p.reference!));
    if (p.counterparty_hint)
      list = list.filter((x) =>
        x.counterparty.toLowerCase().includes(p.counterparty_hint!.toLowerCase())
      );
    return {
      transfers: list.map((x) => ({
        reference: x.reference,
        rail: x.rail,
        direction: x.direction,
        counterparty: x.counterparty,
        amount: fmtMoney(x.amount, ctx.lang),
        createdAt: x.createdAt,
        status: x.status,
        detail: x.statusDetail,
        expectedAt: x.expectedAt
      })),
      guidance: t(
        ctx.lang,
        'İncelemedeki işlem için müşteriye net tahmini zamanı söyle. İade edilen işlemde nedeni açıkla ve yeniden göndermeyi öner.',
        'For held transfers give the expected time. For returned ones explain the reason and suggest re-sending with corrected details.'
      )
    };
  }
};
