import type { ActionContext, ActionDef, PolicyVerdict } from '../actions/types';
import type { PolicyRuleResult } from '../runtime/types';
import { CAPABILITY_LABEL, CHANNEL_LABEL, redirectFor } from './channel-redirect';

/**
 * Policy engine: "the model proposes, code decides".
 *
 * Global guardrails run first (same for every bank, parameterised by its
 * config), then the action's own bank-specific rules. The LLM never sees a
 * code path that lets it skip this.
 */
/** Below this router score the routed intent is too uncertain to gate on. */
export const INTENT_GATE_MIN_SCORE = 0.35;

const NEVER_BLOCKED = new Set(['human_handoff', 'log_disposition']);

export function evaluatePolicy(
  action: ActionDef,
  ctx: ActionContext,
  params: unknown,
  facts: unknown,
  mutating: boolean
): PolicyVerdict {
  const esc = ctx.bank.policy.escalation;
  const global: PolicyRuleResult[] = [];

  const flagged = ctx.customer.flags.filter((f) => esc.flagsRequiringHuman.includes(f));
  global.push({
    id: 'global.customer_flags',
    passed: flagged.length === 0 || !mutating,
    detail: flagged.length ? `flags: ${flagged.join(', ')}` : 'no blocking flags'
  });

  const said = ctx.utterances.join(' ').toLocaleLowerCase(ctx.lang === 'tr' ? 'tr-TR' : 'en-US');
  const hit = esc.triggerPhrases.find((p) =>
    said.includes(p.toLocaleLowerCase(ctx.lang === 'tr' ? 'tr-TR' : 'en-US'))
  );
  global.push({
    id: 'global.trigger_phrases',
    passed: !hit,
    detail: hit ? `customer said "${hit}"` : 'none'
  });

  global.push({
    id: 'global.action_enabled',
    passed: true,
    detail: `${action.name} enabled for ${ctx.bank.id}`
  });

  // Per-intent go-live gate: a routed intent that is still in shadow/off cannot run its capability live.
  const gated =
    ctx.intent &&
    ctx.intent.capability === action.intent &&
    ctx.intent.status !== 'live' &&
    ctx.intent.score >= INTENT_GATE_MIN_SCORE;
  global.push({
    id: 'global.intent_live',
    passed: !gated,
    detail: ctx.intent ? `intent ${ctx.intent.id} is ${ctx.intent.status}` : 'no routed intent'
  });

  // Handoff and logging a call outcome never change money, so a guardrail never blocks them.
  if (!NEVER_BLOCKED.has(action.name) && global.some((r) => !r.passed)) {
    return { decision: 'escalate', rules: global, reason: 'Global guardrail requires a human' };
  }
  // The bank serves this change on another channel only: decline with the approved line (no human needed).
  const redirect = mutating ? redirectFor(ctx.bank, action.intent) : undefined;
  if (redirect) {
    const L = ctx.lang === 'tr' ? 'tr' : 'en';
    return {
      decision: 'deny',
      reason: `${action.intent} is served on ${redirect.channel} only`,
      rules: [
        ...global,
        {
          id: 'channel.redirect',
          passed: false,
          detail: `${action.intent} only via ${redirect.channel}`,
          vars: {
            what: (CAPABILITY_LABEL[action.intent] ?? { tr: action.intent, en: action.intent })[L],
            channel: CHANNEL_LABEL[redirect.channel][L]
          }
        }
      ]
    };
  }
  const v = action.policy(ctx, params, facts);
  return { ...v, rules: [...global, ...v.rules] };
}
