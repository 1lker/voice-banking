import { z } from 'zod';
import { loadStoredDisputes } from '../audit/persist';
import type { Dispute } from '../domain/types';
import { rt } from '../runtime/state';
import { bankTimeZone, fmtMoney, spokenDay, t } from './format';
import type { ActionDef } from './types';

const P = z.object({
  reference: z.string().optional().describe('Dispute reference, if the customer has it')
});

/** Status of the caller's card disputes (ITZ-DURUM). Read-only; disputes from this core and earlier runs. */
export const disputeStatus: ActionDef<z.infer<typeof P>, { disputes: Dispute[] }> = {
  name: 'get_dispute_status',
  intent: 'dispute_status',
  description: {
    en: 'Status of the customer’s existing card disputes (open, investigating, provisional credit, resolved, rejected). Use when they ask what happened to a dispute they already opened.',
    tr: 'Müşterinin açtığı kart itirazlarının durumu (açık, inceleniyor, geçici iade, sonuçlandı, reddedildi).'
  },
  params: P,
  async prepare(ctx) {
    const live = (await ctx.adapter.listDisputes()).filter((d) => d.customerId === ctx.customer.id);
    // On the live runtime, disputes from earlier instances are in Postgres; evals and persona runs never read them.
    const stored = rt().synthetic
      ? []
      : (await loadStoredDisputes(ctx.bank.id)).filter(
          (d) => d.customerId === ctx.customer.id && !live.some((x) => x.id === d.id)
        );
    return { facts: { disputes: [...live, ...stored] }, mutating: false };
  },
  policy() {
    return {
      decision: 'allow',
      rules: [
        {
          id: 'read_only',
          passed: true,
          detail: 'own disputes to the verified caller'
        }
      ]
    };
  },
  async execute(ctx, p, f) {
    const L = ctx.lang;
    const tz = bankTimeZone(ctx.bank.country);
    const ST: Record<Dispute['status'], string> = {
      open: t(L, 'açıldı, incelemeye alınmayı bekliyor', 'open and waiting to be reviewed'),
      investigating: t(L, 'inceleniyor', 'being investigated'),
      provisional_credit: t(
        L,
        'inceleniyor, tutar geçici olarak hesabınıza iade edildi',
        'being investigated, and the amount was credited back to you provisionally'
      ),
      resolved_customer_favor: t(L, 'sizin lehinize sonuçlandı', 'resolved in your favour'),
      rejected: t(L, 'reddedildi', 'declined'),
      escalated: t(L, 'uzman ekibimizde inceleniyor', 'with our specialist team')
    };
    const ds = f.disputes
      .filter((d) => !p.reference || d.id.toLowerCase().includes(p.reference.toLowerCase()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const list = (ds.length ? ds : f.disputes).slice(0, 3);
    if (!list.length)
      return {
        disputes: [],
        summary: t(
          L,
          'Adınıza kayıtlı bir harcama itirazı görünmüyor.',
          'I don’t see any card dispute on your account.'
        ),
        instruction: t(
          L,
          'İtiraz kaydı yok. Bir harcamaya itiraz etmek isterse dispute_charge ile açabilirsin.',
          'No dispute on record. If they want to dispute a charge, you can open one with dispute_charge.'
        )
      };
    return {
      disputes: list.map((d) => ({
        reference: d.id,
        amount: fmtMoney({ ...d.amount, amount: Math.abs(d.amount.amount) }, L),
        opened: spokenDay(d.createdAt, L, tz),
        status: d.status,
        summary: t(
          L,
          `${spokenDay(d.createdAt, L, tz)} açtığınız ${fmtMoney({ ...d.amount, amount: Math.abs(d.amount.amount) }, L)} tutarındaki itirazınız ${ST[d.status]}.`,
          `Your ${fmtMoney({ ...d.amount, amount: Math.abs(d.amount.amount) }, L)} dispute opened ${spokenDay(d.createdAt, L, tz)} is ${ST[d.status]}.`
        )
      })),
      instruction: t(
        L,
        'İlgili itirazın "summary" cümlesini söyle. Süre ya da sonuç tarihi uydurma.',
        'Say the matching dispute’s "summary". Do not invent timelines or decision dates.'
      )
    };
  }
};
