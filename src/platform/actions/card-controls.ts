import { z } from 'zod';
import type { Card, CardControl, CardControls } from '../domain/types';
import type { PolicyRuleResult } from '../runtime/types';
import { sayDigits, t } from './format';
import type { ActionContext, ActionDef } from './types';

const P = z.object({
  control: z
    .enum(['online', 'abroad', 'contactless'])
    .describe(
      'online = internet / 3D Secure purchases, abroad = use outside the country, contactless = tap to pay (NFC)'
    ),
  on: z
    .boolean()
    .optional()
    .describe(
      'true to turn it on, false to turn it off; leave out to just tell the current setting'
    ),
  card_last4: z.string().optional().describe('Last 4 digits of the card, if said'),
  card_kind: z.enum(['debit', 'credit']).optional()
});

interface Facts {
  card: Card;
  controls: CardControls | null;
}

const NAME: Record<CardControl, { tr: string; en: string }> = {
  online: { tr: 'internet alışverişi', en: 'online purchases' },
  abroad: { tr: 'yurt dışı kullanım', en: 'use abroad' },
  contactless: { tr: 'temassız ödeme', en: 'contactless payments' }
};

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
      t(ctx.lang, 'Hangi kart? ', 'Which card? ') +
      (match.length ? match : cards).map((c) => `${c.kind} ****${c.last4}`).join(', ')
  };
}

/**
 * Card usage permissions (KRT-3DS, KRT-YURTDISI, KRT-TEMASSIZ): read or switch internet/3D Secure
 * purchases, use abroad and contactless. A switch is read back and needs a yes.
 */
export const cardControls: ActionDef<z.infer<typeof P>, Facts> = {
  name: 'card_controls',
  intent: 'card_controls',
  description: {
    en: 'Card usage settings: internet / 3D Secure purchases, use abroad, contactless. Tells the current setting, or with on=true/false switches it (read back + yes).',
    tr: 'Kart kullanım ayarları: internet/3D Secure alışveriş, yurt dışı kullanım, temassız. Mevcut durumu söyler ya da on ile açar/kapatır (okuma + onay).'
  },
  params: P,
  async prepare(ctx, p) {
    const r = await pick(ctx, p);
    if (!r.card)
      return {
        facts: { card: null as never, controls: null },
        mutating: p.on !== undefined,
        error: r.ask
      };
    const card = r.card;
    const controls = (await ctx.adapter.cardServicing?.getControls(card.id)) ?? null;
    if (p.on === undefined || !controls) return { facts: { card, controls }, mutating: false };
    const L = ctx.lang;
    const name = NAME[p.control][L];
    const kind = t(L, card.kind === 'credit' ? 'kredi' : 'banka', card.kind);
    const verb = p.on ? t(L, 'açılacak', 'turned on') : t(L, 'kapatılacak', 'turned off');
    return {
      facts: { card, controls },
      mutating: true,
      card: {
        title: t(L, 'Kart ayarı', 'Card setting'),
        lines: [
          {
            label: t(L, 'Kart', 'Card'),
            value: `${card.brand.toUpperCase()} ${card.kind} •••• ${card.last4}`
          },
          { label: t(L, 'Ayar', 'Setting'), value: name },
          {
            label: t(L, 'Yeni durum', 'New state'),
            value: p.on ? t(L, 'Açık', 'On') : t(L, 'Kapalı', 'Off')
          }
        ],
        readback: t(
          L,
          `Son dört hanesi ${card.last4.split('').join(' ')} olan ${kind} kartınızda ${name} ${verb}. Onaylıyor musunuz?`,
          `On your ${kind} card ending ${card.last4.split('').join(' ')}, ${name} will be ${verb}. Do you confirm?`
        ),
        spoken: t(
          L,
          `Onaylarsanız son dört hanesi ${sayDigits(card.last4, 'tr')} olan ${kind} kartınızda ${name} ${p.on ? 'açacağım' : 'kapatacağım'}. Onaylıyor musunuz?`,
          `If you confirm, I'll turn ${p.on ? 'on' : 'off'} ${name} on your ${kind} card ending ${sayDigits(card.last4, 'en')}. Do you confirm?`
        )
      }
    };
  },
  policy(ctx, p, f) {
    if (!f.controls)
      return {
        decision: 'escalate',
        rules: [
          {
            id: 'card_controls.core_supported',
            passed: false,
            detail: 'card system has no settings for this card'
          }
        ],
        reason: 'No card settings on this core'
      };
    if (p.on === undefined)
      return {
        decision: 'allow',
        rules: [
          {
            id: 'read_only',
            passed: true,
            detail: 'settings read, caller owns the card'
          }
        ]
      };
    const rules: PolicyRuleResult[] = [
      {
        id: 'card_controls.card_owned_by_caller',
        passed: f.card.customerId === ctx.customer.id,
        detail: `card ${f.card.id} belongs to ${f.card.customerId}`
      },
      {
        id: 'card_controls.card_active',
        // Opening a channel on a frozen/blocked card would undo the block; closing is always fine.
        passed: !p.on || f.card.status === 'active',
        detail: `card status ${f.card.status}`
      },
      {
        id: 'card_controls.change_needed',
        passed: f.controls[p.control] !== p.on,
        detail: `${p.control} is already ${f.controls[p.control] ? 'on' : 'off'}`
      }
    ];
    const failed = rules.find((r) => !r.passed);
    if (failed) return { decision: 'deny', rules, reason: failed.detail };
    return {
      decision: 'confirm',
      rules: [
        ...rules,
        {
          id: 'card_controls.require_confirmation',
          passed: true,
          detail: 'card setting change: read-back + yes'
        }
      ]
    };
  },
  async execute(ctx, p, f) {
    const L = ctx.lang;
    if (p.on === undefined) {
      const c = f.controls!;
      const st = (on: boolean) => (on ? t(L, 'açık', 'on') : t(L, 'kapalı', 'off'));
      return {
        card: `****${f.card.last4}`,
        online: c.online,
        abroad: c.abroad,
        contactless: c.contactless,
        summary: t(
          L,
          `Son dört hanesi ${sayDigits(f.card.last4, 'tr')} olan kartınızda internet alışverişi ${st(c.online)}, yurt dışı kullanım ${st(c.abroad)}, temassız ödeme ${st(c.contactless)}.`,
          `On your card ending ${sayDigits(f.card.last4, 'en')}: online purchases are ${st(c.online)}, use abroad is ${st(c.abroad)}, contactless is ${st(c.contactless)}.`
        ),
        instruction: t(
          L,
          'Sadece sorulan ayarı söyle. Değiştirmek isterse card_controls aracını on ile çağır.',
          'Say only the setting asked about. To change it, call card_controls with on.'
        )
      };
    }
    const controls = await ctx.adapter.cardServicing!.setControl(f.card.id, p.control, p.on);
    return { ok: true, controls };
  },
  outcome(ctx, p, f, r) {
    if (!r?.controls) return undefined;
    const L = ctx.lang;
    const name = NAME[p.control][L];
    const extra =
      p.control === 'abroad' && p.on
        ? t(
            L,
            ' Dönüşünüzde isterseniz yeniden kapatabilirsiniz.',
            ' You can switch it off again when you are back.'
          )
        : '';
    return t(
      L,
      `Tamam, son dört hanesi ${sayDigits(f.card.last4, 'tr')} olan kartınızda ${name} ${p.on ? 'açıldı' : 'kapatıldı'}.${extra} Başka bir konuda yardımcı olabilir miyim?`,
      `Done: ${name} ${p.on ? 'is now on' : 'is now off'} for your card ending ${sayDigits(f.card.last4, 'en')}.${extra} Is there anything else I can help you with?`
    );
  }
};
