import { z } from 'zod';
import { VoiceTuningSchema } from '../voice/tuning';

const i18n = z.object({ tr: z.string().optional(), en: z.string().optional() });

/**
 * Per-bank configuration. This file is the FDE's main lever: persona, enabled
 * actions, limits, policies, fees and the core adapter. Same code, new bank.
 */
export const BankConfigSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Host label this pack is served on: <subdomain>.<TENANT_BASE_DOMAIN>. Defaults to the bank id. */
  subdomain: z
    .string()
    .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/, 'lowercase DNS label')
    .optional(),
  country: z.enum(['TR', 'US']),
  currency: z.enum(['TRY', 'USD', 'EUR']),
  languages: z.array(z.enum(['tr', 'en'])).min(1),
  defaultLanguage: z.enum(['tr', 'en']),
  theme: z.object({ primary: z.string(), accent: z.string() }),
  /** Path under /public to the bank's logo (optional). */
  logo: z.string().optional(),
  core: z.object({ adapter: z.string() }),
  voice: z.object({
    provider: z.enum(['openai-realtime', 'gemini-live', 'elevenlabs', 'browser-offline']),
    model: z.string(),
    voice: z.string(),
    /** USD per minute, used for the cost-per-call scoreboard. */
    costPerMinuteUsd: z.number(),
    /** Naturalness knobs: VAD, speed, reasoning, noise, transcription. All optional. */
    tuning: VoiceTuningSchema.optional()
  }),
  persona: z.object({
    name: z.string(),
    greeting: i18n,
    style: i18n,
    disclosure: i18n
  }),
  /** Which of the platform's actions this bank turns on. */
  actions: z.record(z.string(), z.object({ enabled: z.boolean() })),
  /** Optional guard chain (src/platform/guards). Missing or enabled:false = off. */
  guards: z.record(z.string(), z.looseObject({ enabled: z.boolean().optional() })).optional(),
  policy: z.object({
    card: z.object({
      requireConfirmation: z.boolean(),
      autoReplaceOnLost: z.boolean()
    }),
    dispute: z.object({
      maxAgeDays: z.number(),
      provisionalCreditMax: z.number(),
      autoApproveMax: z.number(),
      minTenureYearsForAutoApprove: z.number(),
      maxOpenDisputesPerCustomer: z.number()
    }),
    fees: z.object({ waiveMaxPerYear: z.number(), waiveAmountMax: z.number() }),
    escalation: z.object({
      /** Customer flags that always route to a human. */
      flagsRequiringHuman: z.array(z.string()),
      /** Phrases (any language) that force a human handoff. */
      triggerPhrases: z.array(z.string()),
      queueName: i18n,
      businessHours: z.string()
    }),
    readback: z.object({ amounts: z.boolean(), identifiers: z.boolean() })
  }),
  fees: z.array(
    z.object({
      code: z.string(),
      name: i18n,
      explanation: i18n,
      waivable: z.boolean()
    })
  ),
  /** Human cost baseline, for the savings line on the scoreboard. */
  benchmarks: z.object({ humanCostPerCallUsd: z.number(), humanAvgHandleMinutes: z.number() }),
  demoCustomers: z.array(
    z.object({ id: z.string(), name: z.string(), phone: z.string(), scenario: i18n })
  )
});

export type BankConfig = z.infer<typeof BankConfigSchema>;
