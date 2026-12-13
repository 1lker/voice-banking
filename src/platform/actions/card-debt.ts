import { z } from 'zod';
import type { Account, Card, CardStatement, Money } from '../domain/types';
import { bankTimeZone, fmtMoney, sayDigits, spokenDay, t } from './format';
import type { PolicyRuleResult } from '../runtime/types';
import type { ActionContext, ActionDef } from './types';

/** The caller's credit card for statement/limit questions; ask when it is not clear. */
export async function pickCreditCard(ctx: ActionContext, last4?: string) {
  const cards = (await ctx.adapter.listCards(ctx.customer.id)).filter(
    (c) => c.kind === 'credit' && c.status !== 'replaced'
  );
  const match = cards.filter((c) => !last4 || c.last4 === last4);
  if (match.length === 1) return { card: match[0] };
  if (!cards.length)
    return {
      ask: t(
        ctx.lang,
        'Müşterinin adına kredi kartı yok: bunu söyle, başka bir konu olup olmadığını sor.',
        'The customer has no credit card: say so and ask if there is anything else.'
      )
    };
  return {
    ask:
      t(ctx.lang, 'Hangi kredi kartı? ', 'Which credit card? ') +
      (match.length ? match : cards).map((c) => `****${c.last4}`).join(', ')
  };
}

const P = z.object({
  card_last4: z.string().optional().describe('Last 4 digits of the credit card, if said'),
  pay: z
    .enum(['minimum', 'statement', 'full', 'custom'])
    .optional()
    .describe(
      'Only when the customer asks to PAY now: minimum = minimum payment, statement = statement balance, full = everything owed, custom = the amount they said'
    ),
  amount: z
    .number()
    .positive()
    .optional()
    .describe('For pay=custom: the amount in the bank currency')
});

interface Facts {
  card: Card;
  st: CardStatement | null;
  from?: Account;
  amount?: Money;
}

const money = (amount: number, m: Money): Money => ({
  amount: Math.round(amount * 100) / 100,
  currency: m.currency
});

/** Spoken statement summary, written by code so the model reads figures, not computes them. */
function summary(ctx: ActionContext, card: Card, st: CardStatement) {
  const tz = bankTimeZone(ctx.bank.country);
  const L = ctx.lang;
  const f = (m: Money) => fmtMoney(m, L);
  const due = spokenDay(st.dueDate, L, tz);
  const overdue = st.overdue.amount > 0;
  const paid = st.statementBalance.amount <= 0;
  return t(
    L,
    `Son dört hanesi ${sayDigits(card.last4, 'tr')} olan kredi kartınızın ${spokenDay(st.statementDate, L, tz)} kesilen ekstresinden ${paid ? 'ödenmemiş borç kalmadı' : `kalan dönem borcu ${f(st.statementBalance)}, asgari ödeme tutarı ${f(st.minimumDue)}, son ödeme tarihi ${due}`}. Bugüne kadarki toplam borcunuz ${f(st.currentBalance)}, kullanılabilir limitiniz ${f(st.available)}. Bir sonraki hesap kesim tarihi ${spokenDay(st.nextStatementDate, L, tz)}.${overdue ? ` Gecikmiş ${f(st.overdue)} borcunuz var, ${st.daysPastDue} gündür gecikmede; gecikme faizi aylık yüzde ${st.lateInterestPct}.` : ''}`,
    `On your credit card ending ${sayDigits(card.last4, 'en')}, the statement from ${spokenDay(st.statementDate, L, tz)} ${paid ? 'is fully paid' : `has ${f(st.statementBalance)} left to pay, with a minimum payment of ${f(st.minimumDue)} due ${due}`}. Your total balance today is ${f(st.currentBalance)} and your available credit is ${f(st.available)}. The next statement closes ${spokenDay(st.nextStatementDate, L, tz)}.${overdue ? ` ${f(st.overdue)} is past due, ${st.daysPastDue} days late; the penalty rate is ${st.lateInterestPct}% a month.` : ''}`
  );
}

/**
 * Credit card debt: statement, minimum, due date, overdue and late interest (KRT-BORC, KRT-EKSTRE,
 * KRT-GECIKME), and paying it from the customer's own account. Reading is open; a payment is
 * read back and needs a clear yes, and code checks funds and amount.
 */
export const cardDebt: ActionDef<z.infer<typeof P>, Facts> = {
  name: 'card_debt',
  intent: 'card_debt',
  description: {
    en: 'Credit card debt: statement balance, minimum payment, due date, cut-off date, total owed, past-due amount and late interest. With pay=..., pays the card from the customer’s own checking account (read back + yes).',
    tr: 'Kredi kartı borcu: dönem borcu, asgari tutar, son ödeme ve hesap kesim tarihi, toplam borç, gecikmiş borç ve gecikme faizi. pay=... ile borcu müşterinin vadesiz hesabından öder (okuma + onay).'
  },
  params: P,
  async prepare(ctx, p) {
    const pick = await pickCreditCard(ctx, p.card_last4);
    if (!pick.card)
      return {
        facts: { card: null as never, st: null },
        mutating: !!p.pay,
        error: pick.ask
      };
    const card = pick.card;
    const st = (await ctx.adapter.cardServicing?.getStatement(card.id)) ?? null;
    if (!p.pay || !st) return { facts: { card, st }, mutating: !!p.pay && !!st };

    const amount =
      p.pay === 'minimum'
        ? st.minimumDue
        : p.pay === 'statement'
          ? st.statementBalance
          : p.pay === 'full'
            ? st.currentBalance
            : money(p.amount ?? 0, st.currentBalance);
    if (p.pay === 'custom' && !p.amount)
      return {
        facts: { card, st },
        mutating: true,
        error: t(
          ctx.lang,
          `Ne kadar ödemek istediğini sor. Asgari ${fmtMoney(st.minimumDue, 'tr')}, dönem borcu ${fmtMoney(st.statementBalance, 'tr')}, toplam ${fmtMoney(st.currentBalance, 'tr')}.`,
          `Ask how much they want to pay. Minimum ${fmtMoney(st.minimumDue, 'en')}, statement ${fmtMoney(st.statementBalance, 'en')}, total ${fmtMoney(st.currentBalance, 'en')}.`
        )
      };
    // Pay from the customer's own checking account with the most available money.
    const from = (await ctx.adapter.listAccounts(ctx.customer.id))
      .filter((a) => a.type === 'checking')
      .sort((a, b) => b.available.amount - a.available.amount)[0];
    const L = ctx.lang;
    const what = {
      minimum: t(L, ' tutarındaki asgari ödemenizi', 'the minimum payment of'),
      statement: t(L, ' tutarındaki dönem borcunuzu', 'the statement balance of'),
      full: t(L, ' tutarındaki toplam borcunuzu', 'your full balance of'),
      custom: ''
    }[p.pay];
    const digits = sayDigits(card.last4, L);
    return {
      facts: { card, st, from, amount },
      mutating: true,
      card: {
        title: t(L, 'Kart borcu ödemesi', 'Card payment'),
        lines: [
          {
            label: t(L, 'Kart', 'Card'),
            value: `${card.brand.toUpperCase()} •••• ${card.last4}`
          },
          { label: t(L, 'Tutar', 'Amount'), value: fmtMoney(amount, L) },
          { label: t(L, 'Hesaptan', 'From'), value: from ? from.label : '-' }
        ],
        readback: t(
          L,
          `${from ? `${from.label} hesabınızdan` : 'Vadesiz hesabınızdan'} ${fmtMoney(amount, L)}, son dört hanesi ${card.last4.split('').join(' ')} olan kredi kartınıza ödenecek. Onaylıyor musunuz?`,
          `${fmtMoney(amount, L)} from ${from?.label ?? 'your checking account'} to your credit card ending ${card.last4.split('').join(' ')}. Do you confirm?`
        ),
        spoken: t(
          L,
          `Onaylarsanız ${from ? `${from.label} hesabınızdan` : 'vadesiz hesabınızdan'} ${fmtMoney(amount, L)}${what}, son dört hanesi ${digits} olan kredi kartınıza ödeyeceğim. Onaylıyor musunuz?`,
          `If you confirm, I'll pay ${what} ${fmtMoney(amount, L)} from your ${from?.label ?? 'checking account'} to your credit card ending ${digits}. Do you confirm?`
        )
      }
    };
  },
  policy(ctx, p, f) {
    if (!f.st)
      return {
        decision: 'escalate',
        rules: [
          {
            id: 'card_debt.statement_available',
            passed: false,
            detail: `no statement for ${f.card.id} on this core`
          }
        ],
        reason: 'Card system has no statement for this card'
      };
    if (!p.pay)
      return {
        decision: 'allow',
        rules: [
          {
            id: 'read_only',
            passed: true,
            detail: 'statement read, caller owns the card'
          }
        ]
      };
    const amt = f.amount?.amount ?? 0;
    const rules: PolicyRuleResult[] = [
      {
        id: 'card_debt.card_owned_by_caller',
        passed: f.card.customerId === ctx.customer.id,
        detail: `card ${f.card.id} belongs to ${f.card.customerId}`
      },
      {
        id: 'card_debt.nothing_due',
        passed: amt > 0,
        detail: `amount ${amt}`
      },
      {
        id: 'card_debt.over_balance',
        passed: amt <= f.st.currentBalance.amount + 0.001,
        detail: `amount ${amt} vs owed ${f.st.currentBalance.amount}`,
        vars: { owed: fmtMoney(f.st.currentBalance, ctx.lang) }
      },
      {
        id: 'card_debt.insufficient_funds',
        passed: !!f.from && f.from.available.amount >= amt,
        detail: f.from
          ? `available ${f.from.available.amount} in ${f.from.id}`
          : 'no checking account',
        vars: {
          available: f.from ? fmtMoney(f.from.available, ctx.lang) : '-'
        }
      }
    ];
    const failed = rules.find((r) => !r.passed);
    if (failed) return { decision: 'deny', rules, reason: failed.detail };
    return {
      decision: 'confirm',
      rules: [
        ...rules,
        {
          id: 'card_debt.require_confirmation',
          passed: true,
          detail: 'money moves: read-back + yes'
        }
      ]
    };
  },
  async execute(ctx, p, f) {
    if (!p.pay) {
      const st = f.st!;
      const L = ctx.lang;
      const tz = bankTimeZone(ctx.bank.country);
      return {
        card: `****${f.card.last4}`,
        statementBalance: fmtMoney(st.statementBalance, L),
        minimumDue: fmtMoney(st.minimumDue, L),
        dueDate: spokenDay(st.dueDate, L, tz),
        statementDate: spokenDay(st.statementDate, L, tz),
        nextStatementDate: spokenDay(st.nextStatementDate, L, tz),
        totalOwed: fmtMoney(st.currentBalance, L),
        creditLimit: fmtMoney(st.creditLimit, L),
        available: fmtMoney(st.available, L),
        overdue: fmtMoney(st.overdue, L),
        daysPastDue: st.daysPastDue,
        monthlyInterestPct: st.monthlyInterestPct,
        lateInterestPct: st.lateInterestPct,
        summary: summary(ctx, f.card, st),
        instruction: t(
          L,
          'Sadece müşterinin sorduğu kısmı "summary"den söyle. Ödemek isterse card_debt aracını pay ile çağır.',
          'Say only the part of "summary" the customer asked about. If they want to pay, call card_debt with pay.'
        )
      };
    }
    const r = await ctx.adapter.cardServicing!.payCard(f.card.id, f.from!.id, f.amount!);
    return {
      ok: true,
      reference: r.reference,
      paid: fmtMoney(r.paid, ctx.lang),
      statement: r.statement
    };
  },
  outcome(ctx, p, f, r) {
    const st: CardStatement | undefined = r?.statement;
    if (!st) return undefined;
    const L = ctx.lang;
    const left =
      st.statementBalance.amount > 0
        ? t(
            L,
            ` Bu ekstreden kalan borcunuz ${fmtMoney(st.statementBalance, L)}${st.minimumDue.amount > 0 ? `, kalan asgari tutar ${fmtMoney(st.minimumDue, L)}` : ', asgari ödemeniz tamamlandı'}.`,
            ` ${fmtMoney(st.statementBalance, L)} is left on this statement${st.minimumDue.amount > 0 ? `, with ${fmtMoney(st.minimumDue, L)} of the minimum still due` : ', and the minimum payment is covered'}.`
          )
        : t(L, ' Bu ekstrenin borcu tamamen kapandı.', ' This statement is now fully paid.');
    return t(
      L,
      `Tamam, ${r.paid} kredi kartınıza ödendi.${left} Başka bir konuda yardımcı olabilir miyim?`,
      `Done: ${r.paid} has been paid to your credit card.${left} Is there anything else I can help you with?`
    );
  }
};
