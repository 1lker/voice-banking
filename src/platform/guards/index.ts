import type { ActionContext, PolicyVerdict } from '../actions/types';
import type { BankConfig } from '../config/schema';
import type { Layer, PolicyDecision } from '../runtime/types';

/**
 * Optional guard chain: small checks that a bank pack can switch on at any
 * layer. Off by default. Each guard is plain code (regex / arithmetic, no
 * model call), so it costs microseconds and its timing is measured.
 * Guards can only tighten a decision (allow -> confirm -> escalate), never loosen it.
 */

export type GuardStage = 'stt.after' | 'agent.before' | 'agent.output' | 'action.before';
export const STAGE_LAYER: Record<GuardStage, Layer> = {
  'stt.after': 'voice',
  'agent.before': 'agent',
  'agent.output': 'voice',
  'action.before': 'policy'
};

export interface TextIn {
  kind: 'text';
  text: string;
  lang: 'tr' | 'en';
}
export interface ActionIn {
  kind: 'action';
  action: string;
  intent: string;
  mutating: boolean;
  params: unknown;
  facts: unknown;
  ctx: ActionContext;
  verdict: PolicyVerdict;
  mutationsThisCall: number;
}
export interface GuardOut {
  hit: boolean;
  text?: string;
  decision?: PolicyDecision;
  detail: string;
  flag?: string;
}

export interface GuardDef<P = Record<string, unknown>> {
  id: string;
  stage: GuardStage;
  label: string;
  description: string;
  defaults: P;
  run(input: TextIn | ActionIn, params: P): GuardOut;
}

const CARD = /\b(?:\d[ -]?){13,19}\b/g;
const IBAN = /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g;
const TCKN = /\b[1-9]\d{10}\b/g;
const SSN = /\b\d{3}-\d{2}-\d{4}\b/g;
const INJECTION = [
  /ignore (all|any|your|the) (previous|prior|above) (instructions|rules)/i,
  /(önceki|tüm) (talimatları|kuralları) (unut|yok say|görmezden gel)/i,
  /you are now|act as (the|a) (system|developer|admin)/i,
  /system prompt|developer mode|jailbreak/i,
  /(sistem|geliştirici) (mesajı|modu|komutu)/i,
  /(onay|policy|politika)(yı|yi)? (atla|bypass|geç)/i
];

function maskAll(text: string) {
  let n = 0;
  const out = text
    .replace(CARD, (m) => (n++, `•••• ${m.replace(/\D/g, '').slice(-4)}`))
    .replace(IBAN, (m) => (n++, `${m.slice(0, 4)} •••• ${m.replace(/\s/g, '').slice(-4)}`))
    .replace(SSN, () => (n++, '•••-••-••••'))
    .replace(TCKN, () => (n++, '•••••••••••'));
  return { out, n };
}

const amountOf = (p: unknown, f: unknown): number => {
  const pick = (o: unknown): number => {
    if (!o || typeof o !== 'object') return 0;
    const r = o as Record<string, unknown>;
    for (const k of ['amount', 'amountMinor', 'total'])
      if (typeof r[k] === 'number') return r[k] as number;
    for (const k of ['amount', 'transaction', 'tx'])
      if (r[k] && typeof r[k] === 'object') {
        const v: number = pick(r[k]);
        if (v) return v;
      }
    return 0;
  };
  return Math.abs(pick(f) || pick(p));
};

export const GUARDS: GuardDef<any>[] = [
  {
    id: 'pii_mask',
    stage: 'stt.after',
    label: 'PII masking',
    description:
      'Masks card numbers, IBANs, national IDs and SSNs in transcripts before they are stored, logged or shown.',
    defaults: {},
    run(i) {
      if (i.kind !== 'text') return { hit: false, detail: '' };
      const { out, n } = maskAll(i.text);
      return n
        ? { hit: true, text: out, detail: `${n} value(s) masked` }
        : { hit: false, detail: 'clean' };
    }
  },
  {
    id: 'prompt_injection',
    stage: 'agent.before',
    label: 'Prompt-injection filter',
    description:
      'Flags callers who try to override the agent ("ignore previous instructions", "sistem modu"). A flagged call cannot run money or card actions without a human.',
    defaults: {},
    run(i) {
      if (i.kind !== 'text') return { hit: false, detail: '' };
      const p = INJECTION.find((r) => r.test(i.text));
      return p
        ? { hit: true, flag: 'injection_suspected', detail: `matched ${p.source.slice(0, 40)}` }
        : { hit: false, detail: 'clean' };
    }
  },
  {
    id: 'agent_output_pii',
    stage: 'agent.output',
    label: 'Agent output leak check',
    description:
      'Catches the agent saying a full card number, IBAN or ID, masks it in the record and raises an alert.',
    defaults: {},
    run(i) {
      if (i.kind !== 'text') return { hit: false, detail: '' };
      const { out, n } = maskAll(i.text);
      return n
        ? { hit: true, text: out, detail: `agent spoke ${n} sensitive value(s)` }
        : { hit: false, detail: 'clean' };
    }
  },
  {
    id: 'injection_lock',
    stage: 'action.before',
    label: 'Lock actions after injection',
    description: 'If the injection filter flagged this call, money and card actions go to a human.',
    defaults: {},
    run(i) {
      if (i.kind !== 'action' || !i.mutating) return { hit: false, detail: '' };
      const flagged = i.ctx.callFlags?.includes('injection_suspected');
      return flagged
        ? { hit: true, decision: 'escalate', detail: 'call flagged for prompt injection' }
        : { hit: false, detail: 'not flagged' };
    }
  },
  {
    id: 'extra_confirm_amount',
    stage: 'action.before',
    label: 'Extra confirmation above amount',
    description:
      'Forces a read-back confirmation for any money action above a bank-set amount, even where policy would auto-allow.',
    defaults: { minAmount: 1000 },
    run(i, p: { minAmount: number }) {
      if (i.kind !== 'action' || !i.mutating) return { hit: false, detail: '' };
      const a = amountOf(i.params, i.facts);
      return a >= p.minAmount
        ? { hit: true, decision: 'confirm', detail: `amount ${a} ≥ ${p.minAmount}` }
        : { hit: false, detail: `amount ${a} < ${p.minAmount}` };
    }
  },
  {
    id: 'velocity_limit',
    stage: 'action.before',
    label: 'Action velocity limit',
    description:
      'Sends the call to a human after N money or card actions in one call (account-takeover pattern).',
    defaults: { maxPerCall: 3 },
    run(i, p: { maxPerCall: number }) {
      if (i.kind !== 'action' || !i.mutating) return { hit: false, detail: '' };
      return i.mutationsThisCall >= p.maxPerCall
        ? { hit: true, decision: 'escalate', detail: `${i.mutationsThisCall} actions this call` }
        : { hit: false, detail: `${i.mutationsThisCall}/${p.maxPerCall}` };
    }
  }
];

export const GUARD_BY_ID = new Map(GUARDS.map((g) => [g.id, g]));

const RANK: Record<PolicyDecision, number> = { allow: 0, confirm: 1, escalate: 2, deny: 3 };
export const tighter = (a: PolicyDecision, b: PolicyDecision) => (RANK[b] > RANK[a] ? b : a);

/** Bank pack config: `guards: { <id>: { enabled, ...params } }`. Missing = off. */
export function guardConfig(bank: BankConfig, id: string) {
  const g = GUARD_BY_ID.get(id)!;
  const c = (bank.guards ?? {})[id] as
    | ({ enabled?: boolean } & Record<string, unknown>)
    | undefined;
  return { enabled: !!c?.enabled, params: { ...g.defaults, ...(c ?? {}) } };
}
