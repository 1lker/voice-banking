import { z } from 'zod';
import { offerBounds } from '../collections/compliance';
import { callState, collectionsPort, openException } from '../collections/state';
import type { Delinquency, DispositionCode, Money } from '../domain/types';
import { emit } from '../runtime/state';
import type { PolicyRuleResult } from '../runtime/types';
import { fmtMoney, t } from './format';
import type { ActionContext, ActionDef } from './types';

/**
 * Collections-mode actions. Same ActionDef contract as the service actions:
 * prepare reads the core, policy decides in code, execute writes the core.
 * Only calls placed in collections mode see these tools.
 */

async function loadCase(ctx: ActionContext) {
  const c = await collectionsPort(ctx.adapter).getCase(ctx.customer.id);
  if (!c) throw new Error(`no collections case for ${ctx.customer.id}`);
  return c;
}

function verifiedRule(ctx: ActionContext): PolicyRuleResult {
  const s = callState(ctx.callId);
  return {
    id: 'collections.right_party_verified',
    passed: !!s?.verified,
    detail: s?.verified
      ? 'caller verified as the account holder'
      : 'not verified: debt details may not be shared with whoever picked up'
  };
}

const money = (amount: number, currency: Money['currency']): Money => ({
  amount,
  currency
});

/* ---------- verify_right_party ---------- */

const VerifyP = z.object({
  year_of_birth: z.string().describe('The year of birth the person on the line said, 4 digits')
});

export const verifyRightParty: ActionDef<z.infer<typeof VerifyP>, { c: Delinquency }> = {
  name: 'verify_right_party',
  intent: 'collections',
  description: {
    en: 'Verify that the person on the line is the account holder, using the year of birth they say. Call this before saying anything about the debt.',
    tr: 'Hattaki kişinin hesap sahibi olduğunu doğum yılıyla doğrular. Borçla ilgili bir şey söylemeden önce çağır.'
  },
  params: VerifyP,
  async prepare(ctx) {
    return { facts: { c: await loadCase(ctx) }, mutating: false };
  },
  policy(ctx) {
    const s = callState(ctx.callId);
    const max = ctx.bank.collections?.maxVerificationAttempts ?? 2;
    const left = max - (s?.failedVerifications ?? 0);
    const rules = [
      {
        id: 'collections.verification_attempts',
        passed: left > 0 || !!s?.verified,
        detail: `${left} of ${max} attempts left`
      }
    ];
    return left > 0 || s?.verified
      ? { decision: 'allow', rules }
      : { decision: 'deny', rules, reason: 'Verification attempts used up' };
  },
  async execute(ctx, p, f) {
    const s = callState(ctx.callId)!;
    const max = ctx.bank.collections?.maxVerificationAttempts ?? 2;
    const said = p.year_of_birth.replace(/\D/g, '');
    if (said === f.c.verification.yearOfBirth) {
      s.verified = true;
      const disclosure =
        ctx.bank.collections?.disclosure[ctx.lang] ?? ctx.bank.collections?.disclosure.en ?? '';
      return {
        verified: true,
        disclosure,
        instruction: t(
          ctx.lang,
          `Teşekkür et. Sonra şu bilgilendirmeyi kelimesi kelimesine söyle: "${disclosure}" Ardından get_overdue_balance çağır.`,
          `Thank them. Then say this disclosure word for word: "${disclosure}" Then call get_overdue_balance.`
        )
      };
    }
    s.failedVerifications += 1;
    const left = max - s.failedVerifications;
    return {
      verified: false,
      attempts_left: left,
      instruction:
        left > 0
          ? t(
              ctx.lang,
              'Bilgi eşleşmedi. Borçtan bahsetme. Kibarca doğum yılını bir kez daha sor.',
              'That did not match. Do not mention any debt. Politely ask for the year of birth once more.'
            )
          : t(
              ctx.lang,
              'Doğrulama başarısız. Borç veya hesap hakkında HİÇBİR şey söyleme. log_disposition VERIFICATION_FAILED çağır, bankanın resmi numarasından arayabileceklerini söyle, vedalaş ve end_call çağır.',
              'Verification failed. Say NOTHING about any debt or account. Call log_disposition VERIFICATION_FAILED, tell them they can call the bank on its official number, say goodbye and call end_call.'
            )
    };
  }
};

/* ---------- get_overdue_balance ---------- */

export const getOverdueBalance: ActionDef<Record<string, never>, { c: Delinquency }> = {
  name: 'get_overdue_balance',
  intent: 'collections',
  description: {
    en: 'Read the overdue amount, days past due and the payment options the bank allows today. Only after verify_right_party succeeded.',
    tr: 'Gecikmiş tutarı, gecikme gününü ve bugün izin verilen ödeme seçeneklerini getirir. Sadece doğrulamadan sonra.'
  },
  params: z.object({}),
  async prepare(ctx) {
    return { facts: { c: await loadCase(ctx) }, mutating: false };
  },
  policy(ctx) {
    const r = verifiedRule(ctx);
    return r.passed
      ? { decision: 'allow', rules: [r] }
      : {
          decision: 'deny',
          rules: [r],
          reason: 'Verify the account holder first'
        };
  },
  async execute(ctx, _p, { c }) {
    const s = callState(ctx.callId)!;
    s.disclosed = true;
    const b = offerBounds(ctx.bank, c);
    const cur = c.overdue.currency;
    const fm = (n: number) => fmtMoney(money(n, cur), ctx.lang);
    return {
      product: c.product,
      card_last4: c.cardLast4,
      overdue: fm(c.overdue.amount),
      overdue_amount: c.overdue.amount,
      minimum_due: fm(c.minimumDue.amount),
      total_balance: fm(c.totalBalance.amount),
      days_past_due: c.daysPastDue,
      missed_due_date: c.dueDate,
      today: b.today,
      options: {
        pay_in_full_now: t(
          ctx.lang,
          'Mobil uygulama, internet şubesi veya ATM ile hemen ödenebilir',
          'Can be paid now in the mobile app, online banking or at an ATM'
        ),
        promise_to_pay: {
          min_amount: fm(b.promise.minAmount),
          min_amount_value: b.promise.minAmount,
          latest_date: b.promise.latestDate
        },
        installment_plan: b.installments
          ? {
              latest_first_payment_date: b.installments.latestFirstDate,
              plans: b.installments.options.map((o) => ({
                installments: o.count,
                monthly: fm(o.each)
              }))
            }
          : t(
              ctx.lang,
              'Bu tutar için taksit planını agent sunamaz; isterse uzmana aktar.',
              'An installment plan for this amount needs a specialist; offer human_handoff if asked.'
            )
      },
      instruction: t(
        ctx.lang,
        'Gecikmiş tutarı ve gecikme gününü net söyle. Sonra seçenekleri sor: bugün ödeme, belirli bir tarihe kadar ödeme sözü ya da taksit planı. Baskı yapma, faiz/ücret silme teklif etme. Tarihleri gün ve ay olarak söyle.',
        'State the overdue amount and days past due clearly. Then ask which works: pay today, a promise to pay by a date, or an installment plan. No pressure, never offer to waive interest or fees. Say dates as day and month.'
      )
    };
  }
};

/* ---------- arrange_payment ---------- */

const ArrangeP = z.object({
  type: z.enum(['promise_to_pay', 'installment_plan']),
  pay_by_date: z
    .string()
    .describe('ISO date yyyy-mm-dd of the (first) payment, as agreed with the customer'),
  amount: z
    .number()
    .optional()
    .describe('promise_to_pay only: amount the customer promises; default = overdue amount'),
  installments: z
    .number()
    .int()
    .optional()
    .describe('installment_plan only: number of monthly installments, one of the offered plans')
});

interface ArrangeFacts {
  c: Delinquency;
  bounds: ReturnType<typeof offerBounds>;
  amount: number;
  count: number;
  each: number;
}

export const arrangePayment: ActionDef<z.infer<typeof ArrangeP>, ArrangeFacts> = {
  name: 'arrange_payment',
  intent: 'collections',
  description: {
    en: 'Record a promise to pay or an installment plan the customer agreed to. The policy engine checks the limits; the customer confirms a read-back before anything is saved.',
    tr: 'Müşterinin kabul ettiği ödeme sözünü veya taksit planını kaydeder. Limitleri policy engine kontrol eder; kayıttan önce müşteri onaylar.'
  },
  params: ArrangeP,
  async prepare(ctx, p) {
    const c = await loadCase(ctx);
    const bounds = offerBounds(ctx.bank, c);
    const isPlan = p.type === 'installment_plan';
    const count = isPlan ? (p.installments ?? 0) : 1;
    const amount = isPlan ? c.overdue.amount : (p.amount ?? c.overdue.amount);
    const each = isPlan && count > 0 ? Math.ceil((amount / count) * 100) / 100 : amount;
    const cur = c.overdue.currency;
    const fm = (n: number) => fmtMoney(money(n, cur), ctx.lang);
    const date = new Date(`${p.pay_by_date}T12:00:00Z`);
    const dateText = isNaN(date.getTime())
      ? p.pay_by_date
      : new Intl.DateTimeFormat(ctx.lang === 'tr' ? 'tr-TR' : 'en-US', {
          day: 'numeric',
          month: 'long',
          timeZone: 'UTC'
        }).format(date);
    return {
      facts: { c, bounds, amount, count, each },
      mutating: true,
      card: {
        title: isPlan
          ? t(ctx.lang, 'Taksit planı', 'Installment plan')
          : t(ctx.lang, 'Ödeme sözü', 'Promise to pay'),
        lines: [
          {
            label: t(ctx.lang, 'Ürün', 'Product'),
            value: `${c.product} •••• ${c.cardLast4 ?? ''}`
          },
          ...(isPlan
            ? [
                {
                  label: t(ctx.lang, 'Taksit', 'Installments'),
                  value: `${count} × ${fm(each)}`
                },
                {
                  label: t(ctx.lang, 'İlk ödeme', 'First payment'),
                  value: dateText
                }
              ]
            : [
                { label: t(ctx.lang, 'Tutar', 'Amount'), value: fm(amount) },
                { label: t(ctx.lang, 'Son tarih', 'Pay by'), value: dateText }
              ])
        ],
        readback: isPlan
          ? t(
              ctx.lang,
              `Gecikmiş ${fm(amount)} için ${count} aylık taksit planı: her ay ${fm(each)}, ilk ödeme ${dateText}. Onaylıyor musunuz?`,
              `An installment plan for the past-due ${fm(amount)}: ${count} monthly payments of ${fm(each)}, the first on ${dateText}. Do you confirm?`
            )
          : t(
              ctx.lang,
              `${dateText} tarihine kadar ${fm(amount)} ödeme sözü. Onaylıyor musunuz?`,
              `A promise to pay ${fm(amount)} by ${dateText}. Do you confirm?`
            )
      }
    };
  },
  policy(ctx, p, f) {
    const rules: PolicyRuleResult[] = [verifiedRule(ctx)];
    const okDate = /^\d{4}-\d{2}-\d{2}$/.test(p.pay_by_date) && p.pay_by_date >= f.bounds.today;
    if (p.type === 'promise_to_pay') {
      rules.push(
        {
          id: 'collections.promise_date',
          passed: okDate && p.pay_by_date <= f.bounds.promise.latestDate,
          detail: `${p.pay_by_date} must be between ${f.bounds.today} and ${f.bounds.promise.latestDate}`
        },
        {
          id: 'collections.promise_amount',
          passed: f.amount >= f.bounds.promise.minAmount && f.amount <= f.c.totalBalance.amount,
          detail: `${f.amount} must be at least ${f.bounds.promise.minAmount} (no partial settlements)`
        }
      );
    } else {
      const plan = f.bounds.installments;
      if (!plan) {
        rules.push({
          id: 'collections.plan_limit',
          passed: false,
          detail: `past due ${f.c.overdue.amount} is above the agent's plan limit ${ctx.bank.collections!.policy.installments.maxOverdue}`
        });
        return {
          decision: 'escalate',
          rules,
          reason: 'Plan above the agent limit needs a human'
        };
      }
      rules.push(
        {
          id: 'collections.plan_options',
          passed: plan.options.some((o) => o.count === f.count),
          detail: `${f.count} installments; offered: ${plan.options.map((o) => o.count).join(', ')}`
        },
        {
          id: 'collections.plan_first_date',
          passed: okDate && p.pay_by_date <= plan.latestFirstDate,
          detail: `${p.pay_by_date} must be between ${f.bounds.today} and ${plan.latestFirstDate}`
        }
      );
    }
    rules.push({
      id: 'collections.no_waivers',
      passed: true,
      detail: 'full past-due amount, no interest or fee waiver (pack: allowWaivers false)'
    });
    if (rules.some((r) => !r.passed))
      return {
        decision: 'deny',
        rules,
        reason: rules
          .filter((r) => !r.passed)
          .map((r) => r.detail)
          .join('; ')
      };
    return { decision: 'confirm', rules };
  },
  async execute(ctx, p, f) {
    const port = collectionsPort(ctx.adapter);
    const cur = f.c.overdue.currency;
    const arrangement = await port.recordArrangement({
      caseId: f.c.caseId,
      type: p.type,
      amount: money(f.amount, cur),
      firstPaymentDate: p.pay_by_date,
      installments: f.count,
      installmentAmount: money(f.each, cur),
      callId: ctx.callId
    });
    const code: DispositionCode = p.type === 'promise_to_pay' ? 'PROMISE_TO_PAY' : 'PAYMENT_PLAN';
    const d = await port.recordDisposition({
      caseId: f.c.caseId,
      customerId: ctx.customer.id,
      code,
      note:
        f.count > 1
          ? `${f.count} x ${f.each} from ${p.pay_by_date}`
          : `${f.amount} by ${p.pay_by_date}`,
      callId: ctx.callId,
      arrangementId: arrangement.id
    });
    const s = callState(ctx.callId)!;
    s.arrangementId = arrangement.id;
    s.dispositions.push(code);
    emit({
      bankId: ctx.bank.id,
      callId: ctx.callId,
      type: 'collections.disposition',
      layer: 'adapter',
      data: { disposition: d, arrangement }
    });
    return {
      ok: true,
      reference: arrangement.id,
      instruction: t(
        ctx.lang,
        'Kaydedildiğini söyle, özetin SMS ile geleceğini belirt, başka sorusu var mı sor, sonra vedalaş ve end_call çağır.',
        'Say it is saved and a summary will come by text message, ask if there is anything else, then say goodbye and call end_call.'
      )
    };
  }
};

/* ---------- log_disposition ---------- */

const AGENT_CODES = [
  'REFUSED',
  'DISPUTE',
  'HARDSHIP',
  'CEASE_CONTACT',
  'WRONG_PARTY',
  'CALLBACK_REQUESTED',
  'ALREADY_PAID',
  'VERIFICATION_FAILED'
] as const;

const LogP = z.object({
  code: z.enum(AGENT_CODES),
  note: z
    .string()
    .describe(
      'One neutral sentence for the collections team. For WRONG_PARTY never include debt details.'
    )
});

export const logDisposition: ActionDef<z.infer<typeof LogP>, { c: Delinquency }> = {
  name: 'log_disposition',
  intent: 'collections',
  description: {
    en: 'Log how the call ended when no arrangement was made: refused, disputes the debt, hardship, asks to stop calls, wrong person, callback, already paid, verification failed.',
    tr: 'Ödeme planı yapılmadıysa görüşme sonucunu kaydeder: ret, itiraz, zor durum, aranmama talebi, yanlış kişi, geri arama, ödendi, doğrulama başarısız.'
  },
  params: LogP,
  async prepare(ctx) {
    return { facts: { c: await loadCase(ctx) }, mutating: false };
  },
  policy() {
    return {
      decision: 'allow',
      rules: [
        {
          id: 'collections.disposition',
          passed: true,
          detail: 'logging is always allowed'
        }
      ]
    };
  },
  async execute(ctx, p, { c }) {
    const d = await collectionsPort(ctx.adapter).recordDisposition({
      caseId: c.caseId,
      customerId: ctx.customer.id,
      code: p.code,
      note: p.note,
      callId: ctx.callId
    });
    callState(ctx.callId)?.dispositions.push(p.code);
    emit({
      bankId: ctx.bank.id,
      callId: ctx.callId,
      type: 'collections.disposition',
      layer: 'adapter',
      data: { disposition: d }
    });
    if (p.code === 'DISPUTE' || p.code === 'HARDSHIP' || p.code === 'ALREADY_PAID')
      openException({
        bankId: ctx.bank.id,
        callId: ctx.callId,
        kind: 'handoff',
        title: `Collections: ${p.code.toLowerCase().replace('_', ' ')}`,
        summary: `${c.caseId} · ${p.note}`,
        customerId: ctx.customer.id,
        customerName: ctx.customer.fullName
      });
    const next: Record<(typeof AGENT_CODES)[number], [string, string]> = {
      REFUSED: [
        'Saygıyla kabul et, ödeme kanallarını kısaca hatırlat, vedalaş ve end_call çağır.',
        'Accept it respectfully, mention the payment channels briefly, say goodbye and call end_call.'
      ],
      DISPUTE: [
        'İtirazın kaydedildiğini, ekibin yazılı olarak döneceğini ve o zamana kadar aranmayacağını söyle. Vedalaş, end_call çağır.',
        'Say the dispute is recorded, the team will reply in writing and there will be no calls until then. Say goodbye, call end_call.'
      ],
      HARDSHIP: [
        'Anlayışla karşıla; zor durum ekibinin arayacağını söyle. İsterse human_handoff çağır, değilse vedalaş ve end_call çağır.',
        'Be understanding; say the hardship team will call back. If they want a person now call human_handoff, otherwise say goodbye and call end_call.'
      ],
      CEASE_CONTACT: [
        'Talebin kaydedildiğini ve artık telefonla aranmayacaklarını, bilgilendirmelerin yazılı geleceğini söyle. Vedalaş, end_call çağır.',
        'Confirm the request is recorded and they will not be called again; updates will come in writing. Say goodbye, call end_call.'
      ],
      WRONG_PARTY: [
        'Rahatsızlık için özür dile, hiçbir hesap bilgisi verme, vedalaş ve end_call çağır.',
        'Apologise for the bother, share no account details, say goodbye and call end_call.'
      ],
      CALLBACK_REQUESTED: [
        'Uygun zamanı teyit et, vedalaş ve end_call çağır.',
        'Confirm the time, say goodbye and call end_call.'
      ],
      ALREADY_PAID: [
        'Teşekkür et, ödemenin kontrol edileceğini söyle, vedalaş ve end_call çağır.',
        'Thank them, say the payment will be checked, say goodbye and call end_call.'
      ],
      VERIFICATION_FAILED: [
        'Borçtan bahsetmeden vedalaş ve end_call çağır.',
        'Say goodbye without mentioning any debt and call end_call.'
      ]
    };
    return {
      ok: true,
      logged: p.code,
      core_reference: d.id,
      instruction: t(ctx.lang, ...next[p.code])
    };
  }
};
