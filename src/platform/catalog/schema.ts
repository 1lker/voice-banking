import { z } from 'zod';

const i18n = z.object({ tr: z.string().optional(), en: z.string().optional() });

/**
 * A real bank has hundreds to ~1000 call reasons. They map onto a SMALL set of
 * capabilities (the actions + faq + handoff), so 1000 intents is not 1000 tools.
 */
export const CAPABILITIES = [
  'card_freeze',
  'dispute_charge',
  'balance_spending',
  'transfer_status',
  'fee_explain',
  'password_reset',
  'card_debt',
  'card_limit',
  'card_replace',
  'card_controls',
  'card_delivery',
  'account_details',
  'dispute_status',
  'rewards_points',
  'human_handoff',
  'faq',
  'handoff'
] as const;
export type Capability = (typeof CAPABILITIES)[number];

export const IntentSchema = z.object({
  id: z.string(),
  label: i18n,
  /** Plain-language note on what the caller wants (bank-added intents). */
  description: z.string().optional(),
  capability: z.enum(CAPABILITIES),
  status: z.enum(['live', 'shadow', 'off']).default('live'),
  risk: z.enum(['low', 'medium', 'high']).default('low'),
  examples: z.array(z.string()).default([]),
  answer: i18n.optional(),
  policyRefs: z.array(z.string()).default([]),
  source: z.enum(['shipped', 'compiled', 'seed', 'custom']).default('seed'),
  sourceCalls: z.array(z.string()).optional(),
  evals: z
    .array(
      z.object({
        say: z.string(),
        expect: z.object({
          intent: z.string().optional(),
          tool: z.string().optional(),
          decision: z.string().optional()
        })
      })
    )
    .optional()
});

export const DomainSchema = z.object({
  id: z.string(),
  label: i18n,
  intents: z.array(IntentSchema)
});

export const IntentCatalogSchema = z.object({
  bankId: z.string(),
  version: z.number().default(1),
  domains: z.array(DomainSchema)
});

export type Intent = z.infer<typeof IntentSchema>;
export type IntentDomain = z.infer<typeof DomainSchema>;
export type IntentCatalog = z.infer<typeof IntentCatalogSchema>;

export function allIntents(c: IntentCatalog): (Intent & { domain: string })[] {
  return c.domains.flatMap((d) => d.intents.map((i) => ({ ...i, domain: d.id })));
}
