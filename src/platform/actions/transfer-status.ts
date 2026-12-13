import { z } from 'zod';
import { bankTimeZone, fmtMoney, spokenWhen, t } from './format';
import type { ActionDef } from './types';

const P = z.object({
  rail: z
    .enum(['EFT', 'FAST', 'HAVALE', 'SWIFT', 'ACH', 'WIRE', 'ZELLE'])
    .optional()
    .describe(
      'Only if the customer named the kind of transfer (e.g. "wire" -> WIRE, "havale" -> HAVALE)'
    ),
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
    // A filter that matches nothing must not hide the customer's transfers: fall back to the full list.
    if (p.rail && list.some((x) => x.rail === p.rail)) list = list.filter((x) => x.rail === p.rail);
    const tz = bankTimeZone(ctx.bank.country);
    const names = list.map((x) => x.counterparty).join(', ');
    return {
      // Code decides whether the transfer is identified; the model never picks one of several on its own.
      match: list.length === 1 ? 'single' : list.length ? 'multiple' : 'none',
      ...(list.length > 1
        ? {
            ask: t(
              ctx.lang,
              `Birden fazla transfer görüyorum: ${names}. Hangisini soruyorsunuz?`,
              `I can see more than one transfer: ${names}. Which one are you asking about?`
            ),
            instruction: t(
              ctx.lang,
              'Hangi transfer olduğu müşterinin sözlerinden kesin belli değilse durum ya da tarih söyleme; önce "ask" sorusunu sor. Müşterinin söylediği ayrıntı (alıcı, tür, gün) listedeki bir kayıtla uyuşmuyorsa uyuşmadığını söyle, başka bir kaydı onunmuş gibi anlatma.',
              'Unless the customer\'s own words pin down exactly one of these, give no status or date yet; ask the "ask" question first. If a detail the customer gave (recipient, kind, day) does not fit a record, say it does not fit; never present another record as theirs.'
            )
          }
        : {}),
      ...(list.length === 0
        ? {
            say: t(
              ctx.lang,
              'Bu bilgilere uyan bir transfer göremiyorum.',
              "I can't see a transfer that matches those details."
            )
          }
        : {}),
      transfers: list.map((x) => ({
        reference: x.reference,
        rail: x.rail,
        direction: x.direction,
        counterparty: x.counterparty,
        amount: fmtMoney(x.amount, ctx.lang),
        sent: spokenWhen(x.createdAt, ctx.lang, tz),
        status: x.status,
        detail: x.statusDetail,
        // A review hold has no guaranteed release: the core's date is only an estimate.
        ...(x.status === 'held_for_review'
          ? { estimateIfReviewClears: spokenWhen(x.expectedAt, ctx.lang, tz) }
          : { expected: spokenWhen(x.expectedAt, ctx.lang, tz) })
      })),
      guidance: t(
        ctx.lang,
        'Sadece bu sonuçtaki alıcı adını, tutarı, durumu ve günü söyle; gün adı ve saati "sent"/"expected"/"estimateIfReviewClears" alanından aynen al, kendin hesaplama. Birden fazla işlem varsa ve hangisi olduğu belli değilse alıcı adlarını sayıp hangisi olduğunu sor. İncelemedeki (held_for_review) işlemde nedeni "detail" alanındaki gibi söyle, "rutin" deme; tarihi söz verme, sadece "inceleme olumlu sonuçlanırsa tahminen ..." de. İade edilen işlemde nedeni açıkla ve bilgileri düzeltip yeniden göndermeyi öner.',
        'Say only the recipient name, amount, status and day from this result; take weekday and time verbatim from "sent"/"expected"/"estimateIfReviewClears", never work them out yourself. If several transfers could match and it is unclear which one, name the recipients and ask which. For a held_for_review transfer give the reason as in "detail" (do not call it routine) and do not promise a date: say "if the review clears, the estimate is ...". For a returned one explain the reason and suggest re-sending with corrected details.'
      )
    };
  }
};
