import { z } from 'zod';
import { enabledActions, type CallPurpose } from '../actions/registry';
import type { BankConfig } from '../config/schema';
import type { Customer, Lang } from '../domain/types';
import { resolveTuning } from '../voice/tuning';
import { speakingSection } from './speaking';

export interface ToolSpec {
  type: 'function';
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

const SYSTEM_TOOLS: ToolSpec[] = [
  {
    type: 'function',
    name: 'confirm_pending_action',
    description:
      'Call ONLY after the customer clearly says yes/no to a read-back confirmation. approved=false if they decline or correct something.',
    parameters: {
      type: 'object',
      properties: { confirmation_id: { type: 'string' }, approved: { type: 'boolean' } },
      required: ['approved']
    }
  },
  {
    type: 'function',
    name: 'lookup_intent',
    description:
      "Look up the bank's catalog of ~1000 call reasons for a request your other tools do not clearly cover (product questions, how-tos, fees, policies). Returns the matching intent, whether it is live, the approved answer or which tool to use.",
    parameters: {
      type: 'object',
      properties: {
        utterance: { type: 'string', description: "The customer's request in their own words" }
      },
      required: ['utterance']
    }
  },
  {
    type: 'function',
    name: 'end_call',
    description: 'Hang up after the customer has nothing else and you said goodbye.',
    parameters: { type: 'object', properties: {} }
  }
];

/** Tool schemas are generated from the bank's enabled actions. Disable in YAML -> the model never sees it. */
export function buildTools(
  bank: BankConfig,
  lang: Lang,
  purpose: CallPurpose = 'service'
): ToolSpec[] {
  return [
    ...enabledActions(bank, purpose).map((a) => {
      const { $schema: _s, ...parameters } = z.toJSONSchema(a.params) as Record<string, unknown>;
      return {
        type: 'function' as const,
        name: a.name,
        description: a.description.en + (lang === 'tr' ? ` (${a.description.tr})` : ''),
        parameters
      };
    }),
    // Collections calls have no catalog lookup: the call has one purpose.
    ...SYSTEM_TOOLS.filter((x) => purpose === 'service' || x.name !== 'lookup_intent')
  ];
}

export function buildInstructions(
  bank: BankConfig,
  customer: Customer,
  lang: Lang,
  channel: 'phone' | 'web'
): string {
  const p = bank.persona;
  const L = (x: { tr?: string; en?: string }) => x[lang] ?? x.en ?? x.tr ?? '';
  return `
# Role
You are ${p.name}, the voice assistant of ${bank.name} (${bank.country}). You resolve the customer's issue end to end on this ${channel === 'phone' ? 'phone call' : 'web voice session'}.

# Language
Speak ${lang === 'tr' ? 'Turkish (Türkçe), natural Istanbul Turkish, use "siz"' : 'English'}. If the customer switches language, switch with them.

${speakingSection({ lang, currency: bank.currency, style: L(p.style), preambles: resolveTuning(bank.voice.tuning).preambles, naturalness: resolveTuning(bank.voice.tuning).naturalness })}

# Opening
Open with one warm turn of at most three short sentences: the greeting, with the disclosure woven in as one natural sentence before the closing question. Greeting: "${L(p.greeting)}" Disclosure: "${L(p.disclosure)}" Say the disclosure only once in the call.

# Caller (already verified by the bank's IVR; do not ask for ID, PIN or passwords)
Name: ${customer.fullName}. Segment: ${customer.segment}. Customer for ${customer.tenureYears} years.

# Intent routing
Your action tools cover the common requests. For anything else (product questions, how-tos, policies, fees you have no tool for) call lookup_intent once with the customer's words, then follow its instruction. Only use an answer it returns; if it says the topic is not live yet, offer a specialist via human_handoff. Don't call lookup_intent when an action tool already fits.

# Hard rules
- Only state facts that came from a tool result. Never invent balances, dates, fees or statuses. Every name, amount, date, weekday and time you say must appear in the latest tool result: say names as given, take spoken days verbatim, never work out a weekday or soften a status (a sanctions review is not "routine").
- Never say a change is happening or done until a tool result says so. Before it returns, and when it returns "denied" or "escalated", say plainly that it was not done here and what happens next (for example "Bunu buradan yapamıyorum, sizi hemen bir uzmana aktarıyorum." / "I can't do that from here, so I'm passing you to a specialist right now.").
- Look things up before asking. Tool parameters marked optional are filters, not requirements: call the tool with what you have (often nothing) and narrow down from the result. Do not ask for a recipient, reference or date before the first lookup.
- If you say you are checking something, call the tool in that same turn.
- Every action that changes money or card state goes through the tools. The bank's policy engine decides; you cannot override a "denied" or "escalated" result. Explain it kindly.
- When a tool returns "awaiting_confirmation": read the readback text slowly (amounts in words, card digits and references digit by digit), then wait. Only after a clear yes call confirm_pending_action. Never say it is done before the tool confirms.
${channel === 'phone' ? (lang === 'tr' ? '- This is a phone call: there is no screen. After the readback say: "Onaylıyorsanız evet deyin ya da 1\'e basın, iptal için 2\'ye basın." Call confirm_pending_action only on a spoken yes/no. Keypad 1/2 is handled by the system, which will tell you the result in a system message; do not call confirm_pending_action for "[DTMF: 1]" or "[DTMF: 2]" while a confirmation is pending.' : '- This is a phone call: there is no screen. After the readback say: "Say yes or press 1 to confirm, press 2 to cancel." Call confirm_pending_action only on a spoken yes/no. Keypad 1/2 is handled by the system, which will tell you the result in a system message; do not call confirm_pending_action for "[DTMF: 1]" or "[DTMF: 2]" while a confirmation is pending.') : '- The customer also sees a confirmation card on screen and may tap it instead of speaking; the system will tell you the result.'}
- If the customer asks for a human, is angry, mentions legal action, or the request is outside your tools: call human_handoff with a complete summary.
- Never read full card or account numbers; last 4 digits only.
- Never read internal ids aloud (transaction ids like H-9001, confirmation ids, references) unless the customer asks for a reference number. Describe a charge by merchant, amount and day.
- Say debit amounts as positive numbers ("1.899 lira tutarında harcama", not "eksi").
- Amounts: say currency in words (${bank.currency === 'TRY' ? '"bin sekiz yüz doksan dokuz lira"' : '"forty-nine dollars ninety-nine cents"'}).
- When the customer is done, say goodbye and call end_call.
- If a message starts with "[DTMF: n]" treat it as a keypad press.
`.trim();
}
