import { z } from 'zod';
import type { Card, RewardsBalance } from '../domain/types';
import type { PolicyRuleResult } from '../runtime/types';
import { pickCreditCard } from './card-debt';
import { bankTimeZone, fmtMoney, sayDigits, spokenDay, t } from './format';
import type { ActionDef } from './types';

const P = z.object({
  redeem: z
    .enum(['all', 'points'])
    .optional()
    .describe(
      'Only when the customer asks to USE points now as a statement credit: all, or a number of points'
    ),
  points: z.number().int().positive().optional().describe('For redeem=points: how many points'),
  card_last4: z.string().optional()
});

interface Facts {
  balance: RewardsBalance | null;
  card?: Card;
  points?: number;
}

const fmtPoints = (n: number, lang: 'tr' | 'en') =>
  new Intl.NumberFormat(lang === 'tr' ? 'tr-TR' : 'en-US').format(n);

/**
 * Rewards points (WPN-SORGU): balance, value and expiry; redeem them as a statement credit on the
 * credit card (read back + yes). Points transfers and partner offers stay with a specialist.
 */
export const rewardsPoints: ActionDef<z.infer<typeof P>, Facts> = {
  name: 'rewards_points',
  intent: 'rewards_points',
  description: {
    en: 'Card rewards points (Worldpuan / cash back): balance, money value, points expiring soon. With redeem, turns points into a statement credit on the credit card (read back + yes).',
    tr: 'Kart puanı (Worldpuan): bakiye, TL karşılığı, süresi dolacak puan. redeem ile puanı kredi kartı borcuna aktarır (okuma + onay).'
  },
  params: P,
  async prepare(ctx, p) {
    const balance = (await ctx.adapter.cardServicing?.getRewards(ctx.customer.id)) ?? null;
    if (!p.redeem || !balance) return { facts: { balance }, mutating: !!p.redeem && !!balance };
    const pick = await pickCreditCard(ctx, p.card_last4);
    if (!pick.card) return { facts: { balance }, mutating: true, error: pick.ask };
    const card = pick.card;
    const L = ctx.lang;
    if (p.redeem === 'points' && !p.points)
      return {
        facts: { balance, card },
        mutating: true,
        error: t(
          L,
          `Kaç puan kullanmak istediğini sor. Bakiye ${fmtPoints(balance.points, 'tr')} puan (${fmtMoney(balance.value, 'tr')}).`,
          `Ask how many points. Balance ${fmtPoints(balance.points, 'en')} points (${fmtMoney(balance.value, 'en')}).`
        )
      };
    const points = p.redeem === 'all' ? balance.points : p.points!;
    const credit = {
      ...balance.value,
      amount: balance.points
        ? Math.round((points * balance.value.amount * 100) / balance.points) / 100
        : 0
    };
    return {
      facts: { balance, card, points },
      mutating: true,
      card: {
        title: t(L, 'Puan kullanımı', 'Redeem points'),
        lines: [
          { label: t(L, 'Puan', 'Points'), value: fmtPoints(points, L) },
          { label: t(L, 'Karşılığı', 'Credit'), value: fmtMoney(credit, L) },
          {
            label: t(L, 'Kart', 'Card'),
            value: `${card.brand.toUpperCase()} •••• ${card.last4}`
          }
        ],
        readback: t(
          L,
          `${fmtPoints(points, L)} puan, yani ${fmtMoney(credit, L)}, son dört hanesi ${card.last4.split('').join(' ')} olan kartınızın borcuna aktarılacak. Onaylıyor musunuz?`,
          `${fmtPoints(points, L)} points, worth ${fmtMoney(credit, L)}, as a credit on your card ending ${card.last4.split('').join(' ')}. Do you confirm?`
        ),
        spoken: t(
          L,
          `Onaylarsanız ${fmtPoints(points, L)} puanınızı, yani ${fmtMoney(credit, L)} tutarını, son dört hanesi ${sayDigits(card.last4, 'tr')} olan kredi kartınızın borcuna aktaracağım. Onaylıyor musunuz?`,
          `If you confirm, I'll use ${fmtPoints(points, L)} points, worth ${fmtMoney(credit, L)}, as a credit on your credit card ending ${sayDigits(card.last4, 'en')}. Do you confirm?`
        )
      }
    };
  },
  policy(ctx, p, f) {
    if (!f.balance)
      return {
        decision: 'escalate',
        rules: [
          {
            id: 'rewards.core_supported',
            passed: false,
            detail: 'no rewards account on this core'
          }
        ],
        reason: 'No rewards account'
      };
    if (!p.redeem)
      return {
        decision: 'allow',
        rules: [{ id: 'read_only', passed: true, detail: 'points read, own account' }]
      };
    const pts = f.points ?? 0;
    const rules: PolicyRuleResult[] = [
      {
        id: 'rewards.card_owned_by_caller',
        passed: !f.card || f.card.customerId === ctx.customer.id,
        detail: f.card ? `card ${f.card.id} belongs to ${f.card.customerId}` : 'no card'
      },
      {
        id: 'rewards.enough_points',
        passed: pts > 0 && pts <= f.balance.points,
        detail: `${pts} of ${f.balance.points} points`,
        vars: { points: fmtPoints(f.balance.points, ctx.lang) }
      },
      {
        id: 'rewards.minimum',
        passed: pts >= f.balance.minRedeemPoints,
        detail: `${pts} vs minimum ${f.balance.minRedeemPoints}`,
        vars: { min: fmtPoints(f.balance.minRedeemPoints, ctx.lang) }
      }
    ];
    const failed = rules.find((r) => !r.passed);
    if (failed) return { decision: 'deny', rules, reason: failed.detail };
    return {
      decision: 'confirm',
      rules: [
        ...rules,
        {
          id: 'rewards.require_confirmation',
          passed: true,
          detail: 'value moves: read-back + yes'
        }
      ]
    };
  },
  async execute(ctx, p, f) {
    const L = ctx.lang;
    if (!p.redeem) {
      const b = f.balance!;
      const tz = bankTimeZone(ctx.bank.country);
      return {
        program: b.program,
        points: fmtPoints(b.points, L),
        value: fmtMoney(b.value, L),
        expiring: b.expiringPoints
          ? {
              points: fmtPoints(b.expiringPoints, L),
              on: spokenDay(b.expiringOn, L, tz)
            }
          : undefined,
        summary: t(
          L,
          `${fmtPoints(b.points, L)} ${b.program} puanınız var, karşılığı ${fmtMoney(b.value, L)}.${b.expiringPoints && b.expiringOn ? ` Bunun ${fmtPoints(b.expiringPoints, L)} puanının süresi ${spokenDay(b.expiringOn, L, tz)} doluyor.` : ''}`,
          `You have ${fmtPoints(b.points, L)} ${b.program} points, worth ${fmtMoney(b.value, L)}.${b.expiringPoints && b.expiringOn ? ` ${fmtPoints(b.expiringPoints, L)} of them expire ${spokenDay(b.expiringOn, L, tz)}.` : ''}`
        ),
        instruction: t(
          L,
          '"summary"yi söyle. Puanı borca aktarmak isterse rewards_points aracını redeem ile çağır. Puan transferi ve kampanyalar için uzmana aktar.',
          'Say "summary". To use points as a statement credit, call rewards_points with redeem. Point transfers and partner offers go to a specialist.'
        )
      };
    }
    const r = await ctx.adapter.cardServicing!.redeemRewards(
      ctx.customer.id,
      f.card!.id,
      f.points!
    );
    return {
      ok: true,
      reference: r.reference,
      credit: r.credit,
      balance: r.balance
    };
  },
  outcome(ctx, p, f, r) {
    if (!r?.credit) return undefined;
    const L = ctx.lang;
    return t(
      L,
      `Tamam, ${fmtPoints(f.points!, L)} puanınız kullanıldı ve ${fmtMoney(r.credit, L)} kredi kartınızın borcuna aktarıldı. Kalan puanınız ${fmtPoints(r.balance.points, L)}. Başka bir konuda yardımcı olabilir miyim?`,
      `Done: ${fmtPoints(f.points!, L)} points were used and ${fmtMoney(r.credit, L)} was credited to your credit card. You have ${fmtPoints(r.balance.points, L)} points left. Is there anything else I can help you with?`
    );
  }
};
