import { z } from 'zod';
import { BankConfigSchema } from '../config/schema';
import { INTENT_KEYS } from './types';

const i18n = z.object({ tr: z.string(), en: z.string() });

/** What the compiler extracts from procedure + brand docs. */
export const PolicyPartSchema = z.object({
  bank: BankConfigSchema.pick({
    name: true,
    country: true,
    currency: true,
    languages: true,
    defaultLanguage: true,
    theme: true
  }),
  persona: BankConfigSchema.shape.persona,
  policy: BankConfigSchema.shape.policy,
  fees: BankConfigSchema.shape.fees,
  citations: z.array(
    z.object({ field: z.string(), value: z.coerce.string(), source: z.string(), quote: z.string() })
  )
});
export type PolicyPart = z.infer<typeof PolicyPartSchema>;

/** What the compiler mines from historical call transcripts. */
export const IntentPartSchema = z.object({
  intents: z.array(
    z.object({
      key: z.enum(INTENT_KEYS),
      label: i18n,
      keywords: z.array(z.string()).min(1),
      // Models send null for "no procedure doc"; treat it as absent rather than reject the part.
      procedure: z.preprocess((v) => v ?? undefined, z.string().optional())
    })
  ),
  gaps: z.array(z.object({ key: z.string(), label: i18n, handling: z.string() }))
});
export type IntentPart = z.infer<typeof IntentPartSchema>;
