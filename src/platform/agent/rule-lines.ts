/**
 * Bank-approved customer lines for policy outcomes (pack `ruleLines`).
 * Banks are strict about wording, so when a rule refuses a request the agent
 * does not paraphrase: code fills the approved sentence and the turn
 * controller has the model say it verbatim. Pure module (used by the
 * orchestrator, the ops change gate and the UI preview).
 */
import type { BankConfig } from '../config/schema';
import type { PolicyRuleResult } from '../runtime/types';

type Lang = 'tr' | 'en';

export function fillLine(template: string, vars: Record<string, string | number> = {}) {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** First failed rule that has an approved line, rendered. */
export function ruleLineFor(
  bank: Pick<BankConfig, 'ruleLines'>,
  rules: PolicyRuleResult[],
  lang: Lang
): { ruleId: string; text: string } | null {
  for (const r of rules) {
    if (r.passed) continue;
    const tpl = bank.ruleLines?.[r.id]?.[lang] ?? bank.ruleLines?.[r.id]?.en;
    if (tpl) return { ruleId: r.id, text: fillLine(tpl, r.vars) };
  }
  return null;
}

/** Short stable fingerprint of an exact sentence (approval is bound to it). */
export function lineHash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}
