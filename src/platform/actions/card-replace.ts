import { z } from 'zod';
import type { Card, CardShipment } from '../domain/types';
import type { PolicyRuleResult } from '../runtime/types';
import { sayDigits, t } from './format';
import type { ActionContext, ActionDef } from './types';

const P = z.object({
  card_last4: z.string().optional().describe('Last 4 digits of the damaged card, if said'),
  card_kind: z.enum(['debit', 'credit']).optional(),
  reason: z
    .enum(['damaged', 'worn', 'not_reading'])
    .describe(
      'damaged = broken/cracked/bent card, worn = worn out, not_reading = chip or stripe not read'
    ),
  block_old: z
    .boolean()
    .optional()
    .describe(
      'true only if the customer wants the old card closed now; default false: the old card keeps working (contactless / stripe) until the new one arrives'
    )
});

interface Facts {
  card: Card;
  openShipment?: CardShipment;
}

async function pick(ctx: ActionContext, p: z.infer<typeof P>) {
  const cards = (await ctx.adapter.listCards(ctx.customer.id)).filter(
    (c) => c.status !== 'replaced'
  );
  const match = cards.filter(
    (c) => (!p.card_last4 || c.last4 === p.card_last4) && (!p.card_kind || c.kind === p.card_kind)
  );
  if (match.length === 1) return { card: match[0] };
  return {
    ask:
      t(ctx.lang, 'Hangi kart hasarlı? ', 'Which card is damaged? ') +
      (match.length ? match : cards).map((c) => `${c.kind} ****${c.last4}`).join(', ')
  };
}

/**
 * Damaged or worn card: order a replacement with the same account (no lost/stolen block). The
 * old card keeps working until the new one arrives unless the customer asks to close it.
 * Lost or stolen cards go through card_freeze (block + replacement).
 */
export const cardReplace: ActionDef<z.infer<typeof P>, Facts> = {
  name: 'replace_card',
  intent: 'card_replace',
  description: {
    en: 'Damaged, broken, worn card or a chip/stripe that no longer reads: orders a replacement card to the registered address (read back + yes) and says the delivery time. The old card keeps working until then unless block_old=true. Not for lost or stolen cards (use card_freeze).',
    tr: 'Hasarlı, kırık, yıpranmış kart ya da okumayan çip/manyetik şerit: kayıtlı adrese yeni kart gönderir (okuma + onay), teslim süresini söyler. block_old=true değilse eski kart o zamana kadar çalışır. Kayıp/çalıntı için card_freeze.'
  },
  params: P,
  async prepare(ctx, p) {
    const r = await pick(ctx, p);
    if (!r.card) return { facts: { card: null as never }, mutating: true, error: r.ask };
    const card = r.card;
    const shipments = (await ctx.adapter.cardServicing?.listShipments(ctx.customer.id)) ?? [];
    const openShipment = shipments.find(
      (s) =>
        s.cardId &&
        ['preparing', 'shipped', 'out_for_delivery'].includes(s.status) &&
        s.reason === 'replacement' &&
        s.product &&
        s.last4 !== card.last4 &&
        Date.now() - Date.parse(s.createdAt) < 30 * 86400000
    );
    const L = ctx.lang;
    const kind = t(L, card.kind === 'credit' ? 'kredi' : 'banka', card.kind);
    const digits = sayDigits(card.last4, L);
    const old = p.block_old
      ? t(L, 'eski kartınızı da şimdi kapatacağım', "I'll also close the old card now")
      : t(
          L,
          'eski kartınız yenisi gelene kadar açık kalacak; çip okumasa da temassız ödeme çalışıyor olabilir',
          'your old card stays open until then; even with a damaged chip, contactless may still work'
        );
    return {
      facts: { card, openShipment },
      mutating: true,
      card: {
        title: t(L, 'Hasarlı kart yenileme', 'Replace damaged card'),
        lines: [
          {
            label: t(L, 'Kart', 'Card'),
            value: `${card.brand.toUpperCase()} ${card.kind} •••• ${card.last4}`
          },
          {
            label: t(L, 'Yeni kart', 'New card'),
            value: t(L, 'Kayıtlı adrese', 'To the address on file')
          },
          {
            label: t(L, 'Eski kart', 'Old card'),
            value: p.block_old
              ? t(L, 'Şimdi kapatılır', 'Closed now')
              : t(L, 'Yenisi gelene kadar açık', 'Open until the new one arrives')
          }
        ],
        readback: t(
          L,
          `Son dört hanesi ${card.last4.split('').join(' ')} olan ${kind} kartınız için kayıtlı adresinize yeni kart gönderilecek${p.block_old ? ', eski kart şimdi kapatılacak' : ''}. Onaylıyor musunuz?`,
          `A new ${kind} card to replace the one ending ${card.last4.split('').join(' ')}, sent to your address on file${p.block_old ? ', and the old card closed now' : ''}. Do you confirm?`
        ),
        spoken: t(
          L,
          `Onaylarsanız son dört hanesi ${digits} olan ${kind} kartınızın yerine kayıtlı adresinize yeni bir kart göndereceğim; ${old}. Onaylıyor musunuz?`,
          `If you confirm, I'll send a new ${kind} card to replace the one ending ${digits} to your address on file; ${old}. Do you confirm?`
        )
      }
    };
  },
  policy(ctx, p, f) {
    const rules: PolicyRuleResult[] = [
      {
        id: 'card_replace.card_owned_by_caller',
        passed: f.card.customerId === ctx.customer.id,
        detail: `card ${f.card.id} belongs to ${f.card.customerId}`
      },
      {
        // Lost/stolen cards need a block first (card_freeze), not a plain reissue.
        id: 'card_replace.not_blocked',
        passed: f.card.status === 'active' || f.card.status === 'frozen',
        detail: `card status ${f.card.status}`
      },
      {
        id: 'card_replace.no_open_replacement',
        passed: !f.openShipment,
        detail: f.openShipment
          ? `replacement ${f.openShipment.id} already on its way`
          : 'none on its way'
      }
    ];
    const failed = rules.find((r) => !r.passed);
    if (failed) return { decision: 'deny', rules, reason: failed.detail };
    return {
      decision: 'confirm',
      rules: [
        ...rules,
        {
          id: 'card_replace.require_confirmation',
          passed: true,
          detail: 'new card + optional close: read-back + yes'
        }
      ]
    };
  },
  async execute(ctx, p, f) {
    const replacement = await ctx.adapter.orderReplacementCard(f.card.id, 'damaged');
    if (p.block_old) await ctx.adapter.setCardStatus(f.card.id, 'replaced', 'damaged');
    return { ok: true, replacement, oldCard: p.block_old ? 'closed' : 'open' };
  },
  outcome(ctx, p, f, r) {
    if (!r?.replacement) return undefined;
    const L = ctx.lang;
    const eta = r.replacement.etaBusinessDays;
    return t(
      L,
      `Tamam, yeni kartınız sipariş edildi; yaklaşık ${eta} iş günü içinde kayıtlı adresinize gelecek.${p.block_old ? ' Eski kartınız kapatıldı.' : ' Eski kartınız yenisi gelene kadar açık; yeni kartı ilk kullandığınızda eskisi kapanır.'} Başka bir konuda yardımcı olabilir miyim?`,
      `Done: your new card is ordered and should arrive at your address on file in about ${eta} business days.${p.block_old ? ' The old card is closed.' : ' The old card stays open until then and closes when you first use the new one.'} Is there anything else I can help you with?`
    );
  }
};
