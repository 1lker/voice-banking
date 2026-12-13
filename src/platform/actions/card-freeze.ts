import { z } from 'zod';
import type { Card } from '../domain/types';
import { sayDigits, t } from './format';
import type { ActionDef } from './types';

const P = z.object({
  card_last4: z
    .string()
    .optional()
    .describe('Last 4 digits of the card, if the customer said them'),
  card_kind: z.enum(['debit', 'credit']).optional(),
  reason: z.enum(['lost', 'stolen', 'temporary_freeze', 'unfreeze'])
});

export const cardFreeze: ActionDef<z.infer<typeof P>, { card: Card; candidates: Card[] }> = {
  name: 'card_freeze',
  intent: 'card_freeze',
  description: {
    en: 'Freeze, unfreeze, or block a lost/stolen card. Use when the customer lost a card, suspects theft, or wants a temporary lock.',
    tr: 'Kartı geçici kapatır, açar veya kayıp/çalıntı bloke koyar.'
  },
  params: P,
  async prepare(ctx, p) {
    const cards = (await ctx.adapter.listCards(ctx.customer.id)).filter(
      (c) => c.status !== 'replaced'
    );
    let match = cards.filter(
      (c) => (!p.card_last4 || c.last4 === p.card_last4) && (!p.card_kind || c.kind === p.card_kind)
    );
    if (match.length === 0)
      return {
        facts: { card: null as never, candidates: cards },
        mutating: true,
        error:
          t(
            ctx.lang,
            'Eşleşen kart yok. Müşterinin kartları: ',
            'No matching card. Customer cards: '
          ) + cards.map((c) => `${c.kind} ****${c.last4}`).join(', ')
      };
    if (match.length > 1)
      return {
        facts: { card: null as never, candidates: match },
        mutating: true,
        error:
          t(ctx.lang, 'Birden fazla kart var, hangisi? ', 'Multiple cards, ask which one: ') +
          match.map((c) => `${c.kind} ****${c.last4}`).join(', ')
      };
    const card = match[0];
    const verb = {
      lost: t(ctx.lang, 'Kayıp bloke', 'Block as lost'),
      stolen: t(ctx.lang, 'Çalıntı bloke', 'Block as stolen'),
      temporary_freeze: t(ctx.lang, 'Geçici kapat', 'Temporarily freeze'),
      unfreeze: t(ctx.lang, 'Kartı aç', 'Unfreeze')
    }[p.reason];
    const replace =
      (p.reason === 'lost' || p.reason === 'stolen') && ctx.bank.policy.card.autoReplaceOnLost;
    // A caller who lost the card rarely knows its digits: say what makes it recognisable too.
    const only = cards.filter((c) => c.kind === card.kind).length === 1;
    const brand =
      card.brand === 'amex'
        ? 'American Express'
        : card.brand[0].toUpperCase() + card.brand.slice(1);
    const kindTr = card.kind === 'credit' ? 'kredi kartınız' : 'banka kartınız';
    const does = {
      lost: t(ctx.lang, 'kayıp olarak bloke edeceğim', 'block it as lost'),
      stolen: t(ctx.lang, 'çalıntı olarak bloke edeceğim', 'block it as stolen'),
      temporary_freeze: t(ctx.lang, 'geçici olarak kapatacağım', 'freeze it temporarily'),
      unfreeze: t(ctx.lang, 'yeniden kullanıma açacağım', 'unfreeze it')
    }[p.reason];
    return {
      facts: { card, candidates: match },
      mutating: true,
      card: {
        title: verb,
        lines: [
          {
            label: t(ctx.lang, 'Kart', 'Card'),
            value: `${card.brand.toUpperCase()} ${card.kind} •••• ${card.last4}`
          },
          { label: t(ctx.lang, 'İşlem', 'Action'), value: verb },
          ...(replace
            ? [
                {
                  label: t(ctx.lang, 'Yeni kart', 'Replacement'),
                  value: t(ctx.lang, 'Otomatik gönderilecek', 'Will be shipped')
                }
              ]
            : [])
        ],
        readback: t(
          ctx.lang,
          `Son dört hanesi ${card.last4.split('').join(' ')} olan ${card.kind === 'credit' ? 'kredi' : 'banka'} kartınız için: ${verb}. Onaylıyor musunuz?`,
          `For your ${card.kind} card ending ${card.last4.split('').join(' ')}: ${verb}. Do you confirm?`
        ),
        spoken: t(
          ctx.lang,
          `${only ? 'Adınıza kayıtlı tek' : 'Adınıza kayıtlı'} ${brand} ${kindTr}, son dört hanesi ${sayDigits(card.last4, 'tr')}. Onaylarsanız ${does}. Onaylıyor musunuz?`,
          `${only ? `The only ${card.kind} card on your account is` : `I have`} your ${brand} ${card.kind} card ending in ${sayDigits(card.last4, 'en')}. If you confirm, I'll ${does}. Do you confirm?`
        )
      }
    };
  },
  policy(ctx, p, f) {
    const rules = [
      {
        id: 'card.owned_by_caller',
        passed: f.card.customerId === ctx.customer.id,
        detail: `card ${f.card.id} belongs to ${f.card.customerId}`
      },
      {
        id: 'card.state_transition',
        passed: !(p.reason === 'unfreeze' && f.card.status !== 'frozen'),
        detail: `current status ${f.card.status}`
      }
    ];
    if (rules.some((r) => !r.passed))
      return {
        decision: 'deny',
        rules,
        reason: 'Card state does not allow this change'
      };
    if (p.reason === 'unfreeze' && ctx.customer.flags.includes('fraud_watch'))
      return {
        decision: 'escalate',
        rules: [
          ...rules,
          {
            id: 'card.unfreeze_fraud_watch',
            passed: false,
            detail: 'unfreeze on fraud-watch customer needs a human'
          }
        ]
      };
    return {
      decision: ctx.bank.policy.card.requireConfirmation ? 'confirm' : 'allow',
      rules: [
        ...rules,
        {
          id: 'card.require_confirmation',
          passed: true,
          detail: `bank requires confirmation: ${ctx.bank.policy.card.requireConfirmation}`
        }
      ]
    };
  },
  async execute(ctx, p, f) {
    const status = {
      lost: 'blocked_lost',
      stolen: 'blocked_stolen',
      temporary_freeze: 'frozen',
      unfreeze: 'active'
    } as const;
    const card = await ctx.adapter.setCardStatus(f.card.id, status[p.reason], p.reason);
    let replacement;
    if ((p.reason === 'lost' || p.reason === 'stolen') && ctx.bank.policy.card.autoReplaceOnLost)
      replacement = await ctx.adapter.orderReplacementCard(f.card.id);
    return {
      ok: true,
      card: { last4: card.last4, status: card.status },
      replacement
    };
  },
  outcome(ctx, p, f, r) {
    const digits = sayDigits(f.card.last4, ctx.lang);
    const kind = t(
      ctx.lang,
      f.card.kind === 'credit' ? 'kredi kartınız' : 'banka kartınız',
      `${f.card.kind} card`
    );
    const did = {
      lost: t(ctx.lang, 'kayıp olarak bloke edildi', 'is now blocked as lost'),
      stolen: t(ctx.lang, 'çalıntı olarak bloke edildi', 'is now blocked as stolen'),
      temporary_freeze: t(ctx.lang, 'geçici olarak kapatıldı', 'is now temporarily frozen'),
      unfreeze: t(ctx.lang, 'yeniden kullanıma açıldı', 'is active again')
    }[p.reason];
    const eta = r?.replacement?.etaBusinessDays;
    const next = r?.replacement
      ? t(
          ctx.lang,
          ` Yeni kartınız${eta ? ` yaklaşık ${eta} iş günü içinde` : ''} adresinize gönderilecek.`,
          ` A replacement card is on its way${eta ? ` and should arrive in about ${eta} business days` : ''}.`
        )
      : '';
    return t(
      ctx.lang,
      `Tamam, son dört hanesi ${digits} olan ${kind} ${did}.${next} Başka bir konuda yardımcı olabilir miyim?`,
      `Done: your ${kind} ending ${digits} ${did}.${next} Is there anything else I can help you with?`
    );
  }
};
