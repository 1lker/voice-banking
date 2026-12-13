import type { z } from 'zod';
import type { CoreBankingAdapter } from '../adapters/types';
import type { BankConfig } from '../config/schema';
import type { Customer, Lang } from '../domain/types';
import type { ConfirmationCard, PolicyRuleResult } from '../runtime/types';

export interface ActionContext {
  bank: BankConfig;
  adapter: CoreBankingAdapter;
  customer: Customer;
  lang: Lang;
  callId: string;
  utterances: string[]; // what the customer said so far (for escalation triggers)
  /** Catalog intent the latest utterance routed to, if any. */
  intent?: import('../runtime/types').RoutedIntent;
  /** Flags raised on this call by guards. */
  callFlags?: string[];
}

/** Read-only facts an action gathers before anything changes. Policy decides on these. */
export interface Prepared<F> {
  facts: F;
  /** True if the action changes money or card state (needs policy + maybe confirmation). */
  mutating: boolean;
  /** Error to return to the model if the request can't be matched (e.g. no such card). */
  error?: string;
  card?: Omit<ConfirmationCard, 'id'>;
}

export interface PolicyVerdict {
  decision: 'allow' | 'confirm' | 'deny' | 'escalate';
  rules: PolicyRuleResult[];
  reason?: string;
}

/**
 * A bank-agnostic action. Actions only talk to the canonical adapter API, so
 * they run unchanged against every bank's core.
 */
export interface ActionDef<P = any, F = any> {
  name: string;
  intent: string;
  description: Record<Lang, string>;
  params: z.ZodType<P>;
  prepare(ctx: ActionContext, params: P): Promise<Prepared<F>>;
  /** Bank-specific rules, evaluated in code. The model never decides these. */
  policy(ctx: ActionContext, params: P, facts: F): PolicyVerdict;
  execute(ctx: ActionContext, params: P, facts: F): Promise<unknown>;
  /**
   * The outcome line, written by code from what the core returned. The model says
   * this instead of composing its own "done" sentence (turn controller, agent/turn.ts).
   */
  outcome?(ctx: ActionContext, params: P, facts: F, result: any): string | undefined;
}
