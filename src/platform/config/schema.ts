import { z } from 'zod';
import { VoiceTuningSchema } from '../voice/tuning';

const i18n = z.object({ tr: z.string().optional(), en: z.string().optional() });

const hhmm = z.string().regex(/^\d{2}:\d{2}$/, 'HH:MM');

export const CollectionsConfigSchema = z.object({
  enabled: z.boolean(),
  /** Which rulebook the contact rules come from; shown next to every check. */
  regime: z.enum(['tr-bank-policy', 'us-fdcpa-regf']),
  /** Allowed calling window in the customer's local time (their case's time zone). */
  callWindow: z.object({
    start: hhmm,
    end: hhmm,
    /** ISO weekdays allowed (1 = Monday ... 7 = Sunday). */
    days: z.array(z.number().int().min(1).max(7)).min(1),
    basis: i18n
  }),
  /** Outbound attempts allowed in any rolling 7 days (the dial that would exceed it is blocked). */
  maxAttemptsPer7Days: z.number().int().min(1),
  attemptsBasis: i18n,
  /** Said only after right-party verification (never to a third party). */
  disclosure: i18n,
  /** First sentence, before we know who picked up: no mention of the debt. */
  opening: i18n,
  /** Wrong answers before the agent stops and logs VERIFICATION_FAILED. */
  maxVerificationAttempts: z.number().int().min(1).default(2),
  policy: z.object({
    /** A promise-to-pay must fall within this many days from today. */
    promiseToPayMaxDays: z.number().int().min(0),
    /** A promise must cover at least the minimum due. */
    promiseMinimum: z.enum(['minimum_due', 'overdue']),
    installments: z.object({
      enabled: z.boolean(),
      /** Offered plan lengths (months). */
      options: z.array(z.number().int().min(2)),
      /** First instalment must fall within this many days. */
      firstPaymentMaxDays: z.number().int().min(0),
      /** Only below this past-due amount; above goes to a human. */
      maxOverdue: z.number()
    }),
    /** The agent never offers to waive interest or fees, and never settles for less. */
    allowWaivers: z.literal(false)
  })
});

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
    /** Password / PIN resets (password_reset). Optional: defaults in actions/password-reset.ts. */
    credentials: z
      .object({
        /** A SIM change on the registered number this recent sends SMS resets to a human (SIM-swap fraud). */
        simSwapHoldHours: z.number(),
        maxResetsPerDay: z.number()
      })
      .optional(),
    /** Credit card limit changes (card_limit). Optional: defaults in actions/card-limit.ts. */
    cardLimit: z
      .object({
        /** Applied on the call up to this multiple of the current limit and this absolute cap. */
        autoApproveMultiplier: z.number(),
        autoApproveMax: z.number(),
        /** Above the auto band, up to this multiple: filed for credit review (result by SMS). */
        reviewMaxMultiplier: z.number(),
        minTenureYears: z.number(),
        cooldownDays: z.number()
      })
      .optional(),
    escalation: z.object({
      /** Customer flags that always route to a human. */
      flagsRequiringHuman: z.array(z.string()),
      /** Phrases (any language) that force a human handoff. */
      triggerPhrases: z.array(z.string()),
      queueName: i18n,
      businessHours: z.string()
    }),
    /** Abusive callers: calm, redirect once, one warning, then exactly one outcome. */
    conduct: z
      .object({
        onAbuse: z.enum(['transfer', 'end']).default('transfer'),
        warnings: z.number().int().min(0).max(3).default(1)
      })
      .optional(),
    readback: z.object({ amounts: z.boolean(), identifiers: z.boolean() }),
    /**
     * Requests the bank serves only on another channel (capability -> channel),
     * e.g. card_limit -> mobile_app. A CHANGE request for that capability is
     * declined politely with the approved line and a deep link by SMS, so the
     * call resolves without a human. Reading (e.g. "what is my limit") still works.
     */
    channelRedirects: z
      .record(
        z.string(),
        z.object({ channel: z.enum(['mobile_app', 'internet_banking', 'branch', 'atm']) })
      )
      .optional()
  }),
  /**
   * Bank-approved customer wording for policy outcomes, keyed by rule id
   * (e.g. fee.yearly_limit). The agent speaks these verbatim ({placeholders}
   * filled by code); the bank's test team approves the exact sentence.
   */
  ruleLines: z.record(z.string(), i18n).optional(),
  fees: z.array(
    z.object({
      code: z.string(),
      name: i18n,
      explanation: i18n,
      waivable: z.boolean()
    })
  ),
  /**
   * Outbound collections mode: same platform, same voice stack and policy
   * engine, its own opening, tools, limits and contact rules. Optional; a bank
   * without it (or whose core has no collections module) can't place these calls.
   */
  collections: CollectionsConfigSchema.optional(),
  /** Human cost baseline, for the savings line on the scoreboard. */
  benchmarks: z.object({
    humanCostPerCallUsd: z.number(),
    humanAvgHandleMinutes: z.number()
  }),
  demoCustomers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      phone: z.string(),
      scenario: i18n
    })
  )
});

export type BankConfig = z.infer<typeof BankConfigSchema>;
export type CollectionsConfig = z.infer<typeof CollectionsConfigSchema>;
