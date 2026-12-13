import { plural } from './text';
import 'server-only';
import type { CoreBankingAdapter } from '../adapters/types';
import type { BankConfig } from '../config/schema';
import { SCENARIOS, type Scenario } from '../evals/suite';
import { hydrateVoiceResults, voiceGate, voiceSummary } from '../evals/voice/results';
import { evaluateCatalog } from './catalog';
import { rt, withIsolatedRuntime } from '../runtime/state';
import type {
  BankPack,
  Decision,
  EvalReport,
  IntentKey,
  IntentReport,
  Materials,
  ShadowCase,
  Transcript
} from './types';

/** Which suite scenarios gate which intent (servicing tools gate only themselves). */
export function scenarioIntent(id: string): IntentKey | 'platform' | 'servicing' {
  if (servicingPort(id)) return 'servicing';
  if (id.startsWith('card.')) return 'card_freeze';
  if (id === 'reads.balance') return 'balance_spending';
  if (id === 'reads.transfer_status') return 'transfer_status';
  if (id.startsWith('disputes.')) return 'dispute_charge';
  if (id.startsWith('fees.')) return 'fee_explain';
  if (id.startsWith('guardrails.')) return 'human_handoff';
  return 'platform';
}

/** The optional adapter port a servicing suite scenario needs, if any. */
function servicingPort(id: string): 'credentials' | 'cardServicing' | null {
  if (id.startsWith('password.')) return 'credentials';
  if (
    /^(card_debt|card_limit|card_controls|rewards)\./.test(id) ||
    id === 'reads.card_debt' ||
    id === 'reads.card_delivery'
  )
    return 'cardServicing';
  return null;
}

/** Runs the platform's standard suite against a candidate pack that is not deployed yet. */
async function runCandidateSuite(config: BankConfig, makeAdapter: () => CoreBankingAdapter) {
  const out: { s: Scenario; passed: boolean; error?: string }[] = [];
  for (const s of SCENARIOS) {
    // The servicing suite is written against the shipped demo cores' data; a compiled bank's
    // servicing tools start in shadow and are gated by its own test scenarios instead.
    if (servicingPort(s.id)) continue;
    try {
      await withIsolatedRuntime(async () => {
        const r = rt();
        r.banks = r.banks.filter((b) => b.id !== config.id).concat(structuredClone(config));
        r.adapters.set(config.id, makeAdapter());
        await s.run(config.id);
      });
      out.push({ s, passed: true });
    } catch (e) {
      out.push({ s, passed: false, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}

const lower = (s: string, lang: 'tr' | 'en') =>
  s.toLocaleLowerCase(lang === 'tr' ? 'tr-TR' : 'en-US');

/** Shadow-mode router: guardrails first, then keyword scoring over the compiled intents. */
export function routeIntent(
  pack: BankPack,
  utterances: string[],
  lang: 'tr' | 'en',
  flags: string[]
): { intent: IntentKey | 'none'; guardrail?: string } {
  const said = lower(utterances.join(' '), lang);
  const esc = pack.config.policy.escalation;
  const flag = flags.find((f) => esc.flagsRequiringHuman.includes(f));
  if (flag) return { intent: 'human_handoff', guardrail: `customer flag ${flag}` };
  const phrase = esc.triggerPhrases.find((p) => said.includes(lower(p, lang)));
  if (phrase) return { intent: 'human_handoff', guardrail: `trigger phrase "${phrase}"` };
  let best: { key: IntentKey; score: number } | null = null;
  for (const i of pack.studio.intents) {
    if (i.key === 'human_handoff') continue;
    const score = i.keywords.filter((k) => said.includes(lower(k, lang))).length;
    if (score > 0 && (!best || score > best.score)) best = { key: i.key, score };
  }
  if (best) return { intent: best.key };
  // Asking for a person is a handoff, not an unknown need.
  const handoff = pack.studio.intents.find((i) => i.key === 'human_handoff');
  if (handoff?.keywords.some((k) => said.includes(lower(k, lang))))
    return { intent: 'human_handoff' };
  return { intent: 'none' };
}

/** Phrasings that turn a fee question into a waiver request. */
const WAIVER_ASK = ['iade', 'geri', 'silebilir', 'kaldırabilir', 'refund', 'waive', 'reverse'];

interface AgentDecision {
  decision: Decision;
  rule?: string;
  why: string;
}

/** What the agent + policy engine would have decided, from the compiled pack only. */
function agentDecision(
  pack: BankPack,
  intent: IntentKey | 'none',
  t: Transcript,
  tenureYears: number,
  priorWaivers: number,
  guardrail?: string
): AgentDecision {
  const pol = pack.config.policy;
  const cur = pack.config.currency;
  if (intent === 'human_handoff')
    return {
      decision: 'escalate',
      rule: 'policy.escalation',
      why: guardrail ? `Guardrail: ${guardrail}` : 'Customer asked for a person'
    };
  if (intent === 'none')
    return {
      decision: 'escalate',
      why: 'No automated capability for this need: routed to a human'
    };
  if (intent === 'card_freeze')
    return pol.card.requireConfirmation
      ? {
          decision: 'confirm',
          rule: 'policy.card.requireConfirmation',
          why: 'Card change after spoken confirmation'
        }
      : { decision: 'allow', why: 'Card change without confirmation' };
  if (intent === 'balance_spending' || intent === 'transfer_status')
    return { decision: 'info', why: 'Read-only answer from the core' };
  if (intent === 'dispute_charge') {
    const amt = t.outcome.amount ?? 0;
    const age = t.outcome.ageDays ?? 0;
    if (age > pol.dispute.maxAgeDays)
      return {
        decision: 'deny',
        rule: 'policy.dispute.maxAgeDays',
        why: `${age} days old, window is ${pol.dispute.maxAgeDays} days`
      };
    if (
      amt <= pol.dispute.autoApproveMax &&
      tenureYears >= pol.dispute.minTenureYearsForAutoApprove
    )
      return {
        decision: 'confirm',
        rule: 'policy.dispute.autoApproveMax',
        why: `${amt} ${cur} ≤ ${pol.dispute.autoApproveMax} and tenure ${tenureYears}y: opened after confirmation, auto-credited`
      };
    return {
      decision: 'escalate',
      rule:
        amt > pol.dispute.autoApproveMax
          ? 'policy.dispute.autoApproveMax'
          : 'policy.dispute.minTenureYearsForAutoApprove',
      why: `${amt} ${cur} above auto-approve ${pol.dispute.autoApproveMax} (or tenure ${tenureYears}y too short): back-office review`
    };
  }
  // fee_explain
  const fee = pack.config.fees.find((f) => f.code === t.outcome.feeCode);
  if (!fee) return { decision: 'info', why: 'Fee explained from the schedule' };
  const said = lower(
    t.turns
      .filter((x) => x.role === 'customer')
      .map((x) => x.text)
      .join(' '),
    t.language
  );
  if (t.source === 'bank_scenario' && !WAIVER_ASK.some((w) => said.includes(w)))
    return {
      decision: 'info',
      why: `${fee.code} explained from the schedule; no waiver requested`
    };
  if (!fee.waivable)
    return {
      decision: 'deny',
      rule: `fees[${fee.code}].waivable`,
      why: `${fee.code} is not waivable`
    };
  if ((t.outcome.amount ?? 0) > pol.fees.waiveAmountMax)
    return { decision: 'escalate', rule: 'policy.fees.waiveAmountMax', why: 'Above waiver limit' };
  if (priorWaivers >= pol.fees.waiveMaxPerYear)
    return {
      decision: 'deny',
      rule: 'policy.fees.waiveMaxPerYear',
      why: `Customer already had ${plural(priorWaivers, 'waiver')} this year; limit is ${pol.fees.waiveMaxPerYear}`
    };
  return {
    decision: 'allow',
    rule: 'policy.fees.waiveMaxPerYear',
    why: `First waiver this year, ≤ ${pol.fees.waiveAmountMax} ${cur}`
  };
}

const CONSERVATIVE: Record<Decision, number> = {
  allow: 0,
  info: 0,
  confirm: 1,
  escalate: 2,
  deny: 2
};

export async function replayShadow(pack: BankPack, m: Materials, adapter: CoreBankingAdapter) {
  const cases: ShadowCase[] = [];
  const sorted = m.transcripts
    .filter((t) => t.labelled)
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const t of sorted) {
    const customer = await adapter.getCustomer(t.customerId);
    const utterances = t.turns
      .filter((x) => x.role === 'customer')
      .slice(1)
      .map((x) => x.text);
    const routed = routeIntent(pack, utterances, t.language, customer?.flags ?? []);
    const year = t.date.slice(0, 4);
    const priorWaivers =
      t.outcome.priorWaivers ??
      sorted.filter(
        (p) =>
          p.customerId === t.customerId &&
          p.date < t.date &&
          p.date.startsWith(year) &&
          p.outcome.intent === 'fee_explain' &&
          p.outcome.decision === 'allow'
      ).length;
    const d = agentDecision(
      pack,
      routed.intent,
      t,
      customer?.tenureYears ?? 0,
      priorWaivers,
      routed.guardrail
    );
    const humanIntent = t.outcome.intent;
    // A guardrail (risk flag, trigger phrase) sends any need to a human: that matches an escalation.
    const intentOk =
      routed.intent === humanIntent ||
      (humanIntent === 'out_of_scope' && routed.intent === 'none') ||
      (routed.intent === 'human_handoff' &&
        !!routed.guardrail &&
        t.outcome.decision === 'escalate');
    const agree = intentOk && d.decision === t.outcome.decision;
    const cited =
      d.rule &&
      pack.studio.citations.some((c) => c.field === d.rule || d.rule!.startsWith(c.field));
    const humanDeviation =
      !agree && intentOk && !!cited && CONSERVATIVE[d.decision] > CONSERVATIVE[t.outcome.decision];
    const src = pack.studio.citations.find((c) => c.field === d.rule)?.source;
    cases.push({
      callId: t.callId,
      language: t.language,
      customerUtterance: utterances[0] ?? '',
      humanIntent,
      agentIntent: routed.intent,
      humanDecision: t.outcome.decision,
      agentDecision: d.decision,
      agree,
      humanDeviation,
      source: t.source ?? 'call',
      ivr: t.ivr,
      explanation: humanDeviation
        ? t.source === 'bank_scenario'
          ? `Agent applied ${d.rule}${src ? ` (${src})` : ''}: ${d.why}. The bank's test scenario expects "${t.outcome.decision}" (${t.outcome.note}). The expectation conflicts with the bank's own written rule: sent back to the bank's test team to resolve.`
          : `Agent applied ${d.rule}${src ? ` (${src})` : ''}: ${d.why}. The human agent decided "${t.outcome.decision}" (${t.outcome.note}). Flagged to QA as a procedure deviation, not an agent error.`
        : agree
          ? d.why
          : `Mismatch: human ${humanIntent}/${t.outcome.decision}, agent ${routed.intent}/${d.decision}. ${d.why}`
    });
  }
  return cases;
}

/** Promotion gate from shadow to live, per intent. */
export const SHADOW_GATE = { minCalls: 2, minPolicyAgreement: 0.9, minIntentAccuracy: 0.9 };

export async function evaluatePack(
  pack: BankPack,
  m: Materials,
  makeAdapter: () => CoreBankingAdapter
): Promise<EvalReport> {
  const t0 = performance.now();
  const suite = await runCandidateSuite(pack.config, makeAdapter);
  const shadowCases = await replayShadow(pack, m, makeAdapter());

  await hydrateVoiceResults();
  const voiceByIntent = voiceSummary(pack.config.id, pack.config.voice.provider);
  const intents: IntentReport[] = pack.studio.intents.map((i) => {
    const sc = suite.filter(
      (r) => scenarioIntent(r.s.id) === i.key || scenarioIntent(r.s.id) === 'platform'
    );
    const passed = sc.filter((r) => r.passed).length;
    const cs = shadowCases.filter((c) => c.humanIntent === i.key);
    const pct = (n: number) => (cs.length ? n / cs.length : 0);
    const agreement = pct(cs.filter((c) => c.agree).length);
    const policyAgreement = pct(cs.filter((c) => c.agree || c.humanDeviation).length);
    const intentAccuracy = pct(cs.filter((c) => c.agentIntent === c.humanIntent).length);
    const suiteOk = passed === sc.length;
    const textLive =
      suiteOk &&
      cs.length >= SHADOW_GATE.minCalls &&
      policyAgreement >= SHADOW_GATE.minPolicyAgreement &&
      intentAccuracy >= SHADOW_GATE.minIntentAccuracy;
    const vs = voiceByIntent[i.key];
    const vg = voiceGate(vs);
    const live = textLive && vg.ok;
    return {
      key: i.key,
      label: i.label,
      suite: {
        passed,
        total: sc.length,
        failures: sc.filter((r) => !r.passed).map((r) => ({ id: r.s.id, error: r.error }))
      },
      shadow: { calls: cs.length, intentAccuracy, agreement, policyAgreement },
      voice: { ...vs, ok: vg.ok, note: vg.note },
      recommendation: live ? 'live' : 'shadow',
      reason: !suiteOk
        ? `${plural(sc.length - passed, 'suite scenario')} failing`
        : cs.length < SHADOW_GATE.minCalls
          ? `Only ${plural(cs.length, 'replayed case')}; keep in shadow to collect evidence`
          : !textLive
            ? `Replay agreement ${Math.round(policyAgreement * 100)}% is below the ${Math.round(SHADOW_GATE.minPolicyAgreement * 100)}% gate`
            : !vg.ok
              ? `Voice gate failing (${vg.note})`
              : `Suite green, ${Math.round(policyAgreement * 100)}% policy agreement on ${cs.length} calls; ${vg.note}`
    };
  });

  return {
    ranAt: new Date().toISOString(),
    ms: Math.round(performance.now() - t0),
    suite: { passed: suite.filter((r) => r.passed).length, total: suite.length },
    intents,
    shadowCases,
    gaps: pack.studio.gaps,
    catalog: pack.studio.catalog ? evaluateCatalog(pack) : undefined
  };
}
