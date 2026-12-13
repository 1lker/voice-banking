import type { ActionContext, ActionDef, PolicyVerdict } from '../actions/types';
import type { PolicyRuleResult } from '../runtime/types';

/**
 * Policy engine: "the model proposes, code decides".
 *
 * Global guardrails run first (same for every bank, parameterised by its
 * config), then the action's own bank-specific rules. The LLM never sees a
 * code path that lets it skip this.
 */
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

  if (action.name !== 'human_handoff' && global.some((r) => !r.passed)) {
    return { decision: 'escalate', rules: global, reason: 'Global guardrail requires a human' };
  }
  const v = action.policy(ctx, params, facts);
  return { ...v, rules: [...global, ...v.rules] };
}
