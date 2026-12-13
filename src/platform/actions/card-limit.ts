import { z } from 'zod';
import type { Card, CardStatement, LimitRequest, Money } from '../domain/types';
import { pickCreditCard } from './card-debt';
import { bankTimeZone, fmtMoney, sayDigits, spokenDay, t } from './format';
import type { PolicyRuleResult } from '../runtime/types';
import type { ActionContext, ActionDef } from './types';

const P = z.object({
  card_last4: z.string().optional().describe('Last 4 digits of the credit card, if said'),
  change: z
    .enum(['increase', 'decrease'])
    .optional()
    .describe('Only when the customer asks to CHANGE the limit; leave out to just read the limit'),
  new_limit: z
    .number()
    .positive()
    .optional()
    .describe(
      'The total new limit the customer asked for (not the difference), in the bank currency'
    )
});

export const LIMIT_DEFAULTS = {
  autoApproveMultiplier: 1.5,
  autoApproveMax: 150000,
  reviewMaxMultiplier: 3,
  minTenureYears: 1,
  cooldownDays: 90
};

interface Facts {
  card: Card;
  st: CardStatement | null;
  /** apply = changed on the call; review = filed for the credit team. Decided in prepare from policy numbers. */
  mode?: 'apply' | 'review';
  to?: Money;
  autoMax?: number;
  reviewMax?: number;
  daysSinceChange?: number;
}

const DAY = 86400000;
const roundDown = (x: number, step: number) => Math.floor(x / step) * step;

function cfgFor(ctx: ActionContext) {
  return { ...LIMIT_DEFAULTS, ...ctx.bank.policy.cardLimit };
}

/** Highest limit the agent can apply on the call, and the highest it can file for review. */
function bands(ctx: ActionContext, st: CardStatement) {
  const c = cfgFor(ctx);
  const step = st.creditLimit.currency === 'TRY' ? 1000 : 100;
  const cur = st.creditLimit.amount;
  return {
    autoMax: Math.max(
      cur,
      roundDown(Math.min(cur * c.autoApproveMultiplier, c.autoApproveMax), step)
    ),
    reviewMax: roundDown(cur * c.reviewMaxMultiplier, step)
  };
}

/**
 * Credit card limit (KRT-LIMIT, the largest single card reason after debt): read it, raise it within
 * a band the bank sets (applied on the call), file a larger raise for credit review (result by SMS),
 * or lower it. The model proposes a number; code decides the band and writes the outcome.
 */
export const cardLimit: ActionDef<z.infer<typeof P>, Facts> = {
  name: 'card_limit',
  intent: 'card_limit',
  description: {
    en: 'Credit card limit: tells the current limit and available credit; with change=increase/decrease and new_limit, raises it (applied now within the bank’s band, larger amounts go to credit review with an SMS answer) or lowers it. Read back + yes before any change.',
    tr: 'Kredi kartı limiti: mevcut limit ve kullanılabilir limiti söyler; change ve new_limit ile limiti artırır (bankanın aralığında hemen, üstü kredi değerlendirmesine gider, sonuç SMS ile) ya da düşürür. Değişiklikten önce okuma + onay.'
  },
  params: P,
  async prepare(ctx, p) {
    const pick = await pickCreditCard(ctx, p.card_last4);
    if (!pick.card)
      return {
        facts: { card: null as never, st: null },
        mutating: !!p.change,
        error: pick.ask
      };
    const card = pick.card;
    const st = (await ctx.adapter.cardServicing?.getStatement(card.id)) ?? null;
    if (!p.change || !st) return { facts: { card, st }, mutating: !!p.change && !!st };

    const L = ctx.lang;
    const { autoMax, reviewMax } = bands(ctx, st);
    const cur = st.creditLimit;
    if (!p.new_limit)
      return {
        facts: { card, st },
        mutating: true,
        error:
          p.change === 'increase'
            ? t(
                L,
                `Yeni limitin toplam ne kadar olmasını istediğini sor. Mevcut limit ${fmtMoney(cur, 'tr')}; ${fmtMoney({ ...cur, amount: autoMax }, 'tr')} tutarına kadar hemen artırılabilir, daha fazlası kredi değerlendirmesine gider.`,
                `Ask what total limit they want. Current limit ${fmtMoney(cur, 'en')}; up to ${fmtMoney({ ...cur, amount: autoMax }, 'en')} can be applied now, more goes to credit review.`
              )
            : t(
                L,
                `Yeni limitin ne kadar olmasını istediğini sor. Mevcut limit ${fmtMoney(cur, 'tr')}, şu anki borç ${fmtMoney(st.currentBalance, 'tr')}.`,
                `Ask what the new limit should be. Current limit ${fmtMoney(cur, 'en')}, current balance ${fmtMoney(st.currentBalance, 'en')}.`
              )
      };
    const to: Money = { ...cur, amount: p.new_limit };
    const mode: 'apply' | 'review' =
      p.change === 'decrease' || p.new_limit <= autoMax ? 'apply' : 'review';
    const daysSinceChange = st.lastLimitChangeAt
      ? (Date.now() - Date.parse(st.lastLimitChangeAt)) / DAY
      : undefined;
    const digits = sayDigits(card.last4, L);
    const verb =
      p.change === 'decrease'
        ? t(L, 'Limit düşürme', 'Limit decrease')
        : mode === 'apply'
          ? t(L, 'Limit artışı', 'Limit increase')
          : t(L, 'Limit artış başvurusu', 'Limit increase request');
    const spoken =
      mode === 'apply'
        ? t(
            L,
            `Son dört hanesi ${digits} olan kredi kartınızın limiti ${fmtMoney(cur, L)}. Onaylarsanız limitinizi hemen ${fmtMoney(to, L)} olarak güncelleyeceğim. Onaylıyor musunuz?`,
            `The limit on your credit card ending ${digits} is ${fmtMoney(cur, L)}. If you confirm, I'll change it to ${fmtMoney(to, L)} right now. Do you confirm?`
          )
        : t(
            L,
            `${fmtMoney(to, L)} limit, telefonda hemen yapabileceğim ${fmtMoney({ ...cur, amount: autoMax }, L)} tutarının üzerinde; bu yüzden kredi değerlendirme ekibimize başvuru olarak ileteceğim, sonucu bir iş günü içinde SMS ile alacaksınız. Şu an limitiniz değişmeyecek. Onaylıyor musunuz?`,
            `A ${fmtMoney(to, L)} limit is above the ${fmtMoney({ ...cur, amount: autoMax }, L)} I can apply on the phone, so I'll file it with our credit review team and you'll get the decision by text within one business day. Your limit stays as it is for now. Do you confirm?`
          );
    return {
      facts: { card, st, mode, to, autoMax, reviewMax, daysSinceChange },
      mutating: true,
      card: {
        title: verb,
        lines: [
          {
            label: t(L, 'Kart', 'Card'),
            value: `${card.brand.toUpperCase()} •••• ${card.last4}`
          },
          {
            label: t(L, 'Mevcut limit', 'Current limit'),
            value: fmtMoney(cur, L)
          },
          { label: t(L, 'Yeni limit', 'New limit'), value: fmtMoney(to, L) },
          {
            label: t(L, 'Sonuç', 'Result'),
            value:
              mode === 'apply'
                ? t(L, 'Hemen uygulanır', 'Applied now')
                : t(L, 'Kredi değerlendirmesi, SMS ile', 'Credit review, answer by SMS')
          }
        ],
        readback: t(
          L,
          `${verb}: ${fmtMoney(cur, L)} → ${fmtMoney(to, L)}, kart sonu ${card.last4.split('').join(' ')}. Onaylıyor musunuz?`,
          `${verb}: ${fmtMoney(cur, L)} to ${fmtMoney(to, L)}, card ending ${card.last4.split('').join(' ')}. Do you confirm?`
        ),
        spoken
      }
    };
  },
  policy(ctx, p, f) {
    if (!f.st)
      return {
        decision: 'escalate',
        rules: [
          {
            id: 'card_limit.statement_available',
            passed: false,
            detail: `no credit line for ${f.card.id} on this core`
          }
        ],
        reason: 'Card system has no credit line for this card'
      };
    if (!p.change)
      return {
        decision: 'allow',
        rules: [
          {
            id: 'read_only',
            passed: true,
            detail: 'limit read, caller owns the card'
          }
        ]
      };
    const c = cfgFor(ctx);
    const L = ctx.lang;
    const to = f.to?.amount ?? 0;
    const cur = f.st.creditLimit.amount;
    const owned = {
      id: 'card_limit.card_owned_by_caller',
      passed: f.card.customerId === ctx.customer.id,
      detail: `card ${f.card.id} belongs to ${f.card.customerId}`
    };
    if (p.change === 'decrease') {
      const rules: PolicyRuleResult[] = [
        owned,
        {
          id: 'card_limit.direction',
          passed: to < cur,
          detail: `new ${to} vs current ${cur}`
        },
        {
          id: 'card_limit.below_balance',
          passed: to >= f.st.currentBalance.amount,
          detail: `new ${to} vs owed ${f.st.currentBalance.amount}`,
          vars: { owed: fmtMoney(f.st.currentBalance, L) }
        }
      ];
      const failed = rules.find((r) => !r.passed);
      if (failed) return { decision: 'deny', rules, reason: failed.detail };
      return {
        decision: 'confirm',
        rules: [
          ...rules,
          {
            id: 'card_limit.require_confirmation',
            passed: true,
            detail: 'limit change: read-back + yes'
          }
        ]
      };
    }
    const rules: PolicyRuleResult[] = [
      owned,
      {
        id: 'card_limit.direction',
        passed: to > cur,
        detail: `new ${to} vs current ${cur}`
      },
      {
        id: 'card_limit.overdue',
        passed: f.st.overdue.amount <= 0,
        detail: `past due ${f.st.overdue.amount}`
      },
      {
        id: 'card_limit.tenure',
        passed: ctx.customer.tenureYears >= c.minTenureYears,
        detail: `tenure ${ctx.customer.tenureYears} y (min ${c.minTenureYears})`,
        vars: { years: c.minTenureYears }
      },
      {
        id: 'card_limit.cooldown',
        passed: f.daysSinceChange === undefined || f.daysSinceChange >= c.cooldownDays,
        detail:
          f.daysSinceChange === undefined
            ? 'no earlier change'
            : `last change ${Math.round(f.daysSinceChange)} days ago (min ${c.cooldownDays})`,
        vars: { days: c.cooldownDays }
      },
      {
        id: 'card_limit.open_request',
        passed: !f.st.openLimitRequest,
        detail: f.st.openLimitRequest
          ? `request ${f.st.openLimitRequest.id} in review`
          : 'none open'
      },
      {
        id: 'card_limit.max',
        passed: to <= (f.reviewMax ?? 0),
        detail: `new ${to} vs review max ${f.reviewMax}`,
        vars: {
          max: fmtMoney({ ...f.st.creditLimit, amount: f.reviewMax ?? 0 }, L)
        }
      },
      {
        id: 'card_limit.band',
        passed: true,
        detail:
          f.mode === 'apply'
            ? `within auto band (≤ ${f.autoMax}): applied on the call`
            : `above auto band ${f.autoMax}: filed for credit review`
      }
    ];
    const failed = rules.find((r) => !r.passed);
    if (failed) return { decision: 'deny', rules, reason: failed.detail };
    return {
      decision: 'confirm',
      rules: [
        ...rules,
        {
          id: 'card_limit.require_confirmation',
          passed: true,
          detail: 'limit change: read-back + yes'
        }
      ]
    };
  },
  async execute(ctx, p, f) {
    const L = ctx.lang;
    if (!p.change) {
      const st = f.st!;
      const { autoMax } = bands(ctx, st);
      const tz = bankTimeZone(ctx.bank.country);
      const open = st.openLimitRequest;
      return {
        card: `****${f.card.last4}`,
        creditLimit: fmtMoney(st.creditLimit, L),
        available: fmtMoney(st.available, L),
        totalOwed: fmtMoney(st.currentBalance, L),
        canRaiseNowUpTo: fmtMoney({ ...st.creditLimit, amount: autoMax }, L),
        openRequest: open
          ? {
              to: fmtMoney(open.to, L),
              filed: spokenDay(open.createdAt, L, tz)
            }
          : undefined,
        summary: t(
          L,
          `Son dört hanesi ${sayDigits(f.card.last4, 'tr')} olan kredi kartınızın limiti ${fmtMoney(st.creditLimit, L)}, kullanılabilir limitiniz ${fmtMoney(st.available, L)}.${open ? ` ${fmtMoney(open.to, L)} için limit artış başvurunuz değerlendirmede.` : ''}`,
          `The limit on your credit card ending ${sayDigits(f.card.last4, 'en')} is ${fmtMoney(st.creditLimit, L)}, with ${fmtMoney(st.available, L)} available.${open ? ` Your request for ${fmtMoney(open.to, L)} is in review.` : ''}`
        ),
        instruction: t(
          L,
          'Müşterinin sorduğunu "summary"den söyle. Limit değişikliği isterse card_limit aracını change ve new_limit ile çağır.',
          'Say what the customer asked from "summary". If they want a change, call card_limit with change and new_limit.'
        )
      };
    }
    const r = await ctx.adapter.cardServicing!.changeLimit(f.card.id, f.to!, f.mode!, ctx.callId);
    return { ok: true, request: r };
  },
  outcome(ctx, p, f, r) {
    const req: LimitRequest | undefined = r?.request;
    if (!req) return undefined;
    const L = ctx.lang;
    const more = t(
      L,
      'Başka bir konuda yardımcı olabilir miyim?',
      'Is there anything else I can help you with?'
    );
    if (req.status === 'applied')
      return t(
        L,
        `Tamam, son dört hanesi ${sayDigits(f.card.last4, 'tr')} olan kredi kartınızın limiti ${fmtMoney(req.to, L)} oldu. ${more}`,
        `Done: the limit on your credit card ending ${sayDigits(f.card.last4, 'en')} is now ${fmtMoney(req.to, L)}. ${more}`
      );
    return t(
      L,
      `Tamam, ${fmtMoney(req.to, L)} limit başvurunuzu kredi değerlendirme ekibimize ilettim. Sonucu bir iş günü içinde SMS ile alacaksınız; o zamana kadar limitiniz ${fmtMoney(req.from, L)} olarak kalıyor. ${more}`,
      `Done: I've filed your request for a ${fmtMoney(req.to, L)} limit with our credit review team. You'll get the decision by text within one business day; until then your limit stays at ${fmtMoney(req.from, L)}. ${more}`
    );
  }
};
