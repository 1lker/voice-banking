import 'server-only';
import { cardFreeze } from '../actions/card-freeze';
import { disputeCharge } from '../actions/dispute-charge';
import { feeExplain } from '../actions/fee-explain';
import type { ActionContext, ActionDef } from '../actions/types';
import type { BankConfig } from '../config/schema';
import type { Card, CardStatement, Customer, Transaction } from '../domain/types';
import { ACTIONS } from '../actions/registry';
import { CAPABILITY_LABEL, CHANNEL_LABEL, type Channel } from '../policy/channel-redirect';
import { lineHash, ruleLineFor } from '../agent/rule-lines';
import { evaluatePolicy } from '../policy/engine';

/**
 * Test scenarios written FROM the rule the ops lead stated. Field note: "scenarios
 * and test sign-off" is what delays a bank's go-live most, so every spoken
 * rule arrives with its own boundary tests (just inside / just outside the new
 * limit), run against the policy engine on the candidate pack AND on the live
 * pack, so the test team sees exactly which customer outcomes change.
 */

export type Decision = 'allow' | 'confirm' | 'deny' | 'escalate';

export interface GeneratedScenario {
  id: string;
  title: { tr: string; en: string };
  expect: Decision;
  before: Decision;
  after: Decision;
  passed: boolean;
  /** Outcome differs from today's live pack (the change in behaviour the team signs off). */
  changed: boolean;
  /** Exact bank-approved sentence the customer hears after the change (refusals), if the pack has one. */
  line?: { ruleId: string; lang: 'tr' | 'en'; text: string; hash: string };
}

interface Case {
  id: string;
  title: { tr: string; en: string };
  expect: Decision;
  action: ActionDef<any, any>;
  params: unknown;
  facts: (bank: BankConfig) => unknown;
  utterances?: string[];
  /** Default true: the request changes something. */
  mutating?: boolean;
}

const CUSTOMER: Customer = {
  id: 'scenario',
  fullName: 'Test Müşteri',
  phone: '+900000000000',
  preferredLanguage: 'tr',
  segment: 'retail',
  tenureYears: 3,
  flags: []
};

/** A clean, active card owned by the scenario customer: gate scenarios never touch live customers. */
const CARD: Card = {
  id: 'CARD-SCN',
  customerId: CUSTOMER.id,
  accountId: 'ACC-SCN',
  last4: '0000',
  brand: 'visa',
  kind: 'debit',
  status: 'active'
};

function tx(bank: BankConfig, amount: number, opts: Partial<Transaction> = {}): Transaction {
  return {
    id: 'TX-SCN',
    accountId: 'ACC-SCN',
    postedAt: new Date().toISOString(),
    merchant: 'SCENARIO',
    category: 'test',
    amount: { amount, currency: bank.currency },
    status: 'posted',
    ...opts
  };
}

const waivableFee = (bank: BankConfig) => bank.fees.find((f) => f.waivable)?.code;
const money = (n: number, bank: BankConfig) =>
  `${n.toLocaleString(bank.country === 'TR' ? 'tr-TR' : 'en-US')} ${bank.currency}`;

function limitFacts(bank: BankConfig, change: boolean) {
  const m = (amount: number) => ({ amount, currency: bank.currency });
  const st = {
    cardId: 'CARD-SCN',
    creditLimit: m(50000),
    available: m(45000),
    currentBalance: m(5000),
    statementBalance: m(0),
    minimumDue: m(0),
    overdue: m(0),
    daysPastDue: 0
  } as unknown as CardStatement;
  return {
    card: { ...CARD, kind: 'credit' as const },
    st,
    ...(change ? { mode: 'apply' as const, to: m(60000), autoMax: 75000, reviewMax: 150000 } : {})
  };
}

/** Boundary cases for one edited knob, written against the NEW value. */
function casesFor(path: string, to: unknown, bank: BankConfig): Case[] {
  const fee = waivableFee(bank);
  if (path === 'policy.fees.waiveMaxPerYear' && fee) {
    const n = Number(to);
    const small = Math.min(10, bank.policy.fees.waiveAmountMax);
    const ask = (prior: number) => ({
      action: feeExplain,
      params: { request_waiver: true },
      facts: () => ({
        fee: tx(bank, -small, { feeCode: fee }),
        waivedThisYear: prior
      })
    });
    const out: Case[] = [];
    if (n > 0)
      out.push({
        id: `fees.refund_${n}_of_${n}`,
        title: {
          tr: `Bu yıl ${n - 1} iade almış müşteri ücret iadesi istiyor → iade teklif edilir`,
          en: `Customer with ${n - 1} refund(s) this year asks for one → refund offered`
        },
        expect: 'confirm',
        ...ask(n - 1)
      });
    out.push({
      id: `fees.refund_${n + 1}_of_${n}`,
      title: {
        tr: `Bu yıl ${n} iade almış müşteri tekrar istiyor → kibarca reddedilir`,
        en: `Customer with ${n} refund(s) this year asks again → politely refused`
      },
      expect: 'deny',
      ...ask(n)
    });
    if (n > 1)
      out.push({
        id: 'fees.refund_first',
        title: {
          tr: 'Bu yıl hiç iade almamış müşteri → iade teklif edilir',
          en: 'Customer with no refunds this year → refund offered'
        },
        expect: 'confirm',
        ...ask(0)
      });
    return out;
  }
  if (path === 'policy.fees.waiveAmountMax' && fee) {
    const max = Number(to);
    const ask = (amount: number) => ({
      action: feeExplain,
      params: { request_waiver: true },
      facts: () => ({
        fee: tx(bank, -amount, { feeCode: fee }),
        waivedThisYear: 0
      })
    });
    return [
      {
        id: 'fees.amount_at_limit',
        title: {
          tr: `${money(max, bank)} tutarındaki ücret için iade → teklif edilir`,
          en: `Refund of a ${money(max, bank)} fee → offered`
        },
        expect: 'confirm',
        ...ask(max)
      },
      {
        id: 'fees.amount_over_limit',
        title: {
          tr: `${money(max + 1, bank)} tutarındaki ücret için iade → reddedilir`,
          en: `Refund of a ${money(max + 1, bank)} fee → refused`
        },
        expect: 'deny',
        ...ask(max + 1)
      }
    ];
  }
  if (path === 'policy.dispute.maxAgeDays') {
    const d = Number(to);
    const ask = (ageDays: number) => ({
      action: disputeCharge,
      params: { transaction_id: 'TX-SCN', reason: 'unrecognized' },
      facts: () => ({ tx: tx(bank, -500), ageDays, openDisputes: 0 })
    });
    return [
      {
        id: 'dispute.on_last_day',
        title: {
          tr: `${d} gün önceki harcamaya itiraz → itiraz açılır`,
          en: `Dispute on a ${d}-day-old charge → opened`
        },
        expect: 'confirm',
        ...ask(d)
      },
      {
        id: 'dispute.day_after',
        title: {
          tr: `${d + 1} gün önceki harcamaya itiraz → süre dolmuş, reddedilir`,
          en: `Dispute on a ${d + 1}-day-old charge → outside window, refused`
        },
        expect: 'deny',
        ...ask(d + 1)
      }
    ];
  }
  if (path === 'policy.dispute.maxOpenDisputesPerCustomer') {
    const m = Number(to);
    const ask = (open: number) => ({
      action: disputeCharge,
      params: { transaction_id: 'TX-SCN', reason: 'unrecognized' },
      facts: () => ({ tx: tx(bank, -500), ageDays: 3, openDisputes: open })
    });
    const out: Case[] = [];
    if (m > 0)
      out.push({
        id: 'dispute.open_under_max',
        title: {
          tr: `${m - 1} açık itirazı olan müşteri yeni itiraz açar → açılır`,
          en: `Customer with ${m - 1} open disputes files another → opened`
        },
        expect: 'confirm',
        ...ask(m - 1)
      });
    out.push({
      id: 'dispute.open_at_max',
      title: {
        tr: `${m} açık itirazı olan müşteri → insana yönlendirilir`,
        en: `Customer with ${m} open disputes → routed to a human`
      },
      expect: 'escalate',
      ...ask(m)
    });
    return out;
  }
  if (path === 'policy.channelRedirects' && to && typeof to === 'object') {
    const out: Case[] = [];
    for (const [cap, v] of Object.entries(to as Record<string, { channel: Channel }>)) {
      const action = ACTIONS[cap];
      if (!action) continue;
      const what = CAPABILITY_LABEL[cap] ?? { tr: cap, en: cap };
      const ch = CHANNEL_LABEL[v.channel];
      out.push({
        id: `redirect.${cap}.change`,
        title: {
          tr: `Müşteri telefonda ${what.tr.toLocaleLowerCase('tr-TR')} istiyor → ${ch.tr} yönlendirilir, bağlantı SMS ile gider (insana aktarılmaz)`,
          en: `Caller asks for ${what.en.toLowerCase()} on the phone → sent to ${ch.en} with an SMS link (no human)`
        },
        expect: 'deny',
        action,
        params: cap === 'card_limit' ? { change: 'increase', new_limit: 60000 } : ({} as unknown),
        // A clean credit card in the auto band: today the change is offered on the call.
        facts: () => (cap === 'card_limit' ? limitFacts(bank, true) : {})
      });
      if (cap === 'card_limit')
        out.push({
          id: 'redirect.card_limit.read',
          title: {
            tr: 'Müşteri sadece limitini soruyor → telefonda söylenir (değişmedi)',
            en: 'Caller only asks what the limit is → told on the call (unchanged)'
          },
          expect: 'allow',
          action,
          params: {},
          mutating: false,
          facts: () => limitFacts(bank, false)
        });
    }
    if (!(to as Record<string, unknown>).card_freeze)
      out.push({
        id: 'redirect.other_request',
        title: {
          tr: 'Başka bir işlem (kart dondurma) → telefonda yapılır, onay sorulur (değişmedi)',
          en: 'A different request (card freeze) → done on the call after confirmation (unchanged)'
        },
        expect: 'confirm',
        action: cardFreeze,
        params: { card_last4: '0000', reason: 'temporary_freeze' },
        facts: () => ({ card: CARD, candidates: [CARD] }),
        utterances: ['Kartımı dondurmak istiyorum']
      });
    return out;
  }
  if (path === 'policy.escalation.triggerPhrases' && Array.isArray(to)) {
    const phrase = String(to[to.length - 1]);
    return [
      {
        id: 'escalation.new_phrase',
        title: {
          tr: `Müşteri "${phrase}" diyor ve kart dondurmak istiyor → insana yönlendirilir`,
          en: `Customer says "${phrase}" and asks to freeze a card → routed to a human`
        },
        expect: 'escalate',
        action: cardFreeze,
        params: { card_last4: '0000', reason: 'temporary_freeze' },
        facts: () => ({ card: CARD, candidates: [CARD] }),
        utterances: [`Bakın ${phrase}, kartımı hemen dondurun`]
      },
      {
        id: 'escalation.ordinary_caller',
        title: {
          tr: 'Sıradan bir müşteri kart dondurmak istiyor → onay sorulur (değişmedi)',
          en: 'Ordinary caller asks to freeze a card → confirmation asked (unchanged)'
        },
        expect: 'confirm',
        action: cardFreeze,
        params: { card_last4: '0000', reason: 'temporary_freeze' },
        facts: () => ({ card: CARD, candidates: [CARD] }),
        utterances: ['Kartımı dondurmak istiyorum']
      }
    ];
  }
  return [];
}

function decide(
  c: Case,
  bank: BankConfig,
  lang: 'tr' | 'en' = 'tr'
): { decision: Decision; line?: GeneratedScenario['line'] } {
  const ctx = {
    bank,
    adapter: null as never,
    customer: CUSTOMER,
    lang,
    callId: 'scenario',
    utterances: c.utterances ?? []
  } as ActionContext;
  try {
    const v = evaluatePolicy(c.action, ctx, c.params, c.facts(bank), c.mutating ?? true);
    const l = v.decision === 'deny' ? ruleLineFor(bank, v.rules, lang) : null;
    return {
      decision: v.decision as Decision,
      line: l ? { ruleId: l.ruleId, lang, text: l.text, hash: lineHash(l.text) } : undefined
    };
  } catch {
    return { decision: 'deny' };
  }
}

export function generateScenarios(
  edits: { path: string; to: unknown }[],
  live: BankConfig,
  candidate: BankConfig,
  lang: 'tr' | 'en' = candidate.defaultLanguage === 'en' ? 'en' : 'tr'
): GeneratedScenario[] {
  return edits.flatMap((e) =>
    casesFor(e.path, e.to, candidate).map((c) => {
      const before = decide(c, live, lang).decision;
      const after = decide(c, candidate, lang);
      return {
        id: c.id,
        title: c.title,
        expect: c.expect,
        before,
        after: after.decision,
        passed: after.decision === c.expect,
        changed: before !== after.decision,
        line: after.line
      };
    })
  );
}

/** Unique customer sentences the change makes the agent say (what the test team approves word for word). */
export function approvedLinesOf(gen: GeneratedScenario[]) {
  const seen = new Map<string, NonNullable<GeneratedScenario['line']>>();
  for (const g of gen) if (g.line) seen.set(g.line.hash, g.line);
  return [...seen.values()];
}
