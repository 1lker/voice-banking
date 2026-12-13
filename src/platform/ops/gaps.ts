import 'server-only';
import { ACTIONS } from '../actions/registry';
import { loadRecentCalls } from '../audit/persist';
import { getCatalog, routeFast } from '../catalog/loader';
import { allIntents, type Intent } from '../catalog/schema';
import type { BankConfig } from '../config/schema';
import type { CallRecord } from '../runtime/types';
import { getBank, rt } from '../runtime/state';

/**
 * Learn from handoffs. Every call the AI handed to a person is a gap in the
 * bank pack. We group them by what the caller wanted (catalog intent) and why
 * the agent could not do it, so the bank's ops lead can teach the agent once
 * and the next call is handled. Honest boundary: when no platform capability
 * can do the job, the gap goes to the platform backlog (engineering), which
 * then benefits every bank.
 */

export type GapReason =
  /** The router found no intent for what the caller said. */
  | 'no_intent'
  /** The intent exists but is in shadow/off for this bank. */
  | 'not_live'
  /** The intent's capability is an action this bank has switched off. */
  | 'action_off'
  /** The intent only goes to a person (capability handoff / FAQ with no approved answer). */
  | 'no_tool'
  /** The bank's policy sent it to a person (a rule, not a gap: see Rules). */
  | 'policy'
  /** The caller asked for a person. */
  | 'asked_human'
  /** A live tool existed; the agent still handed off. */
  | 'agent_missed';

export interface GapCall {
  callId: string;
  at: string;
  utterance: string;
  customerName: string;
  simulated: boolean;
}

export interface Gap {
  key: string;
  reason: GapReason;
  /** Intent the router picks now (or the closest candidate when it abstains). */
  intentId?: string;
  intentLabel?: string;
  intentStatus?: Intent['status'];
  capability?: string;
  count: number;
  people: number;
  calls: GapCall[];
  lastAt: string;
  /** What teaching would do; null when it needs engineering. */
  teach: {
    teachable: boolean;
    /** Bank config key of the platform action that can do this (enabled or not). */
    actionKey?: string;
    tool?: string;
    why: string;
  };
}

/** Plain hints from a caller's words to the platform capability that can do it. */
const HINTS: [string, RegExp][] = [
  [
    'card_replace',
    /(çip|cip|hasar|kırık|kırıldı|okumuyor|yıpran|bozul|damaged|chip|broken|worn|not reading)/i
  ],
  ['card_freeze', /(kayıp|kaybett|çalındı|dondur|lost|stolen|freeze)/i],
  ['card_delivery', /(kart\w*\s+(gelmedi|nerede|teslim|ulaşmadı)|kargo|delivery|hasn'?t arrived)/i],
  ['password_reset', /(şifre|parola|\bpin\b|password)/i],
  ['card_limit', /(limit)/i],
  ['card_debt', /(borç|ekstre|asgari|son ödeme|debt|statement|minimum payment)/i],
  ['rewards_points', /(puan|bonus|chip-?para|points|miles)/i],
  ['dispute_charge', /(itiraz|tanımadığım|tanımıyorum|dispute|didn'?t make)/i],
  ['transfer_status', /(havale|eft|fast|transfer|wire)/i],
  ['balance_spending', /(bakiye|harcama|balance|spent)/i],
  ['fee_explain', /(ücret|masraf|aidat|komisyon|fee)/i],
  ['account_details', /(iban|hesap numara|account number)/i]
];

export function capabilityHint(text: string): string | undefined {
  return HINTS.find(([key, re]) => re.test(text) && ACTIONS[key])?.[0];
}

const ASKED_HUMAN =
  /(temsilci|müşteri hizmet|insanla|bir insan|yetkili|operatör|representative|real person|human|agent please|operator)/i;

/** The caller's line that the handoff answered: last substantive user turn before it. */
function gapUtterance(c: CallRecord): string {
  const until = c.handoff?.at ?? c.endedAt ?? new Date().toISOString();
  const lines = c.transcript
    .filter((t) => t.role === 'user' && t.at <= until && !/^\[?dtmf/i.test(t.text))
    .map((t) => t.text.trim())
    .filter(Boolean);
  const real = lines.filter((l) => l.split(/\s+/).length >= 3);
  return (real.at(-1) ?? lines.at(-1) ?? c.routedIntent?.text ?? '').slice(0, 300);
}

function classify(bank: BankConfig, c: CallRecord, utterance: string) {
  const byId = new Map(allIntents(getCatalog(bank.id)).map((i) => [i.id, i]));
  const d = routeFast(bank.id, utterance);
  const topId = d.intentId ?? d.stages?.find((s) => s.top)?.top?.intentId;
  const intent = topId ? byId.get(topId) : undefined;
  let reason: GapReason;
  if (c.handoff?.reason === 'policy_escalation') reason = 'policy';
  else if (ASKED_HUMAN.test(utterance) && utterance.split(/\s+/).length <= 8)
    reason = 'asked_human';
  else if (d.decision !== 'route' || !intent) reason = 'no_intent';
  else if (intent.status !== 'live') reason = 'not_live';
  else if (intent.capability === 'handoff' || (intent.capability === 'faq' && !intent.answer))
    reason = 'no_tool';
  else if (ACTIONS[intent.capability] && !bank.actions[intent.capability]?.enabled)
    reason = 'action_off';
  else reason = 'agent_missed';
  return { reason, intent };
}

function teachFor(reason: GapReason, utterances: string[], intent?: Intent): Gap['teach'] {
  if (reason === 'policy')
    return {
      teachable: false,
      why: 'A bank rule sent this to a person. To change that, say the new rule to the ops agent.'
    };
  if (reason === 'asked_human')
    return { teachable: false, why: 'The caller asked for a person. Nothing to teach.' };
  // A router guess below its threshold is not evidence of what the caller wanted: only trust the
  // intent's capability when the router actually picked it.
  const fromIntent =
    reason !== 'no_intent' && intent && ACTIONS[intent.capability] ? intent.capability : undefined;
  const key = capabilityHint(utterances.join(' ')) ?? fromIntent;
  if (!key)
    return {
      teachable: false,
      why: 'No platform capability can do this yet: needs a new capability (engineering). It goes to the platform backlog and, once built, every bank can switch it on.'
    };
  return {
    teachable: true,
    actionKey: key,
    tool: ACTIONS[key].name,
    why: `The platform can already do this with ${ACTIONS[key].name}. Teaching maps the request to it, makes it live and writes its test scenarios.`
  };
}

/** Handoff gaps for a bank, newest first. Live memory plus persisted calls (survive deploys). */
export async function collectGaps(bankId: string, opts: { limit?: number } = {}): Promise<Gap[]> {
  const bank = getBank(bankId);
  const seen = new Map<string, CallRecord>();
  for (const c of await loadRecentCalls(bankId, opts.limit ?? 400)) seen.set(c.id, c);
  for (const c of rt().calls.values()) if (c.bankId === bankId && !c.synthetic) seen.set(c.id, c);
  const groups = new Map<string, Gap>();
  for (const c of seen.values()) {
    if (c.outcome !== 'handoff' || c.synthetic) continue;
    const utterance = gapUtterance(c);
    if (!utterance) continue;
    const { reason, intent } = classify(bank, c, utterance);
    const key = `${reason}:${intent?.id ?? capabilityHint(utterance) ?? 'unknown'}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        reason,
        intentId: intent?.id,
        intentLabel: intent
          ? (intent.label[bank.defaultLanguage === 'en' ? 'en' : 'tr'] ??
            intent.label.en ??
            intent.id)
          : undefined,
        intentStatus: intent?.status,
        capability: intent?.capability,
        count: 0,
        people: 0,
        calls: [],
        lastAt: c.startedAt,
        teach: { teachable: false, why: '' }
      };
      groups.set(key, g);
    }
    g.count++;
    if (!c.simulated) g.people++;
    if (c.startedAt > g.lastAt) g.lastAt = c.startedAt;
    g.calls.push({
      callId: c.id,
      at: c.handoff?.at ?? c.startedAt,
      utterance,
      customerName: c.customerName,
      simulated: !!c.simulated
    });
  }
  const out = [...groups.values()];
  for (const g of out) {
    g.calls.sort((a, b) => b.at.localeCompare(a.at));
    g.calls = g.calls.slice(0, 20);
    const intent = g.intentId
      ? allIntents(getCatalog(bankId)).find((i) => i.id === g.intentId)
      : undefined;
    g.teach = teachFor(
      g.reason,
      g.calls.map((x) => x.utterance),
      intent
    );
  }
  // Real people first, then volume, then recency.
  return out.sort(
    (a, b) => b.people - a.people || b.count - a.count || b.lastAt.localeCompare(a.lastAt)
  );
}
