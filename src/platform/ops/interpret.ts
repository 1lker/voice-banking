import 'server-only';
import type { BankConfig } from '../config/schema';
import { llmAvailable, llmJson } from '../studio/compile';
import { KNOBS, knobView } from './policy-change';
import { readRedirect } from '../policy/channel-redirect';

/**
 * Typed path (and fallback) of "deploy by talking": one sentence from the
 * ops lead -> structured knob edits. On voice, Gemini Live does this itself
 * through the propose_policy_change tool. Here: deterministic rules for the
 * common phrasings first (instant, offline), then an LLM for the rest.
 */

export interface Interpretation {
  edits: { path: string; value: unknown }[];
  engine: string;
  note?: string;
}

const WORDS: Record<string, number> = {
  bir: 1,
  iki: 2,
  üç: 3,
  uc: 3,
  dört: 4,
  dort: 4,
  beş: 5,
  bes: 5,
  altı: 6,
  alti: 6,
  yedi: 7,
  sekiz: 8,
  dokuz: 9,
  on: 10,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  once: 1,
  twice: 2,
  thrice: 3
};

function count(s: string): number | null {
  const m =
    s.match(/(\d+)\s*(kez|kere|defa|sefer|times?|adet|iade)/) ??
    s.match(
      /\b(bir|iki|üç|uc|dört|dort|beş|bes|altı|alti|yedi|sekiz|dokuz|on|one|two|three|four|five|six|seven|eight|nine|ten)\s*(kez|kere|defa|sefer|times?|adet|iade|refunds?|waivers?)/
    ) ??
    s.match(/\b(once|twice|thrice)\b/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : (WORDS[m[1]] ?? null);
}

function amount(s: string): number | null {
  const m =
    s.match(/(\d[\d.,]*)\s*(bin\s*)?(tl|lira|try|usd|dolar|dollars?|\$)/) ??
    s.match(/\$\s*(\d[\d.,]*)/);
  if (!m) return null;
  let n = Number(m[1].replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
  if (m[2]) n *= 1000;
  return Number.isFinite(n) ? n : null;
}

function rules(text: string): Interpretation['edits'] {
  const s = text.toLocaleLowerCase('tr-TR');
  const fee = /(ücret|ucret|masraf|aidat|fee)/.test(s);
  const refund = /(iade|refund|waiv|muaf|sil)/.test(s);
  const dispute = /(itiraz|dispute|chargeback)/.test(s);
  const out: Interpretation['edits'] = [];
  if ((fee || refund) && !dispute) {
    const n = count(s);
    if (n != null && /(yıl|yil|year|annual|senede)/.test(s))
      out.push({ path: 'policy.fees.waiveMaxPerYear', value: n });
    const a = amount(s);
    // A limit, not an action: "en fazla 1.000 TL iade" yes, "5000 TL iade yap" no.
    if (
      a != null &&
      refund &&
      /(en fazla|üst limit|limit|sınır|kadar|max|up to|cap|at most)/.test(s)
    )
      out.push({ path: 'policy.fees.waiveAmountMax', value: a });
  }
  if (dispute) {
    const days = s.match(/(\d+)\s*(gün|gun|days?)/);
    if (days) out.push({ path: 'policy.dispute.maxAgeDays', value: Number(days[1]) });
    const a = amount(s);
    if (a != null && /(otomatik|auto)/.test(s))
      out.push({ path: 'policy.dispute.autoApproveMax', value: a });
    const open = s.match(/(\d+)\s*(açık|acik|open)/);
    if (open)
      out.push({
        path: 'policy.dispute.maxOpenDisputesPerCustomer',
        value: Number(open[1])
      });
  }
  const redirect = readRedirect(text);
  if (redirect)
    out.push({
      path: 'policy.channelRedirects',
      value: { capability: redirect.capability, channel: redirect.channel }
    });
  const quoted = text.match(/["“'‘]([^"”'’]{2,60})["”'’]/);
  if (quoted && /(insan|temsilci|human|agent|specialist|yönlendir|yonlendir|aktar)/.test(s))
    out.push({ path: 'policy.escalation.triggerPhrases', value: quoted[1] });
  return out;
}

const SYSTEM = `You turn one sentence from a bank's operations lead into changes to the bank's voice-agent policy.
Only these knobs exist (path, type, current value). Use the exact path. Never invent knobs.
For "phrase" knobs the value is ONE new phrase to add. For the "redirect" knob (policy.channelRedirects) the value is "capability:channel" (channel: mobile_app|internet_banking|branch|atm; capability e.g. card_limit, password_reset, card_controls) for "X can only be done in the app/branch/...". Locked knobs cannot change: return no edit and explain in "note".
Only read values the sentence states. A request to perform a transaction (refund/pay customers now), to approve or ship a change, or a negative value is NOT a policy change: return no edits and say why in "note".
Answer with JSON: {"edits":[{"path":str,"value":number|boolean|string}],"note":str}. If the sentence asks for nothing these knobs cover, return {"edits":[],"note":"why"}.`;

export async function interpret(bank: BankConfig, utterance: string): Promise<Interpretation> {
  const hit = rules(utterance);
  if (hit.length) return { edits: hit, engine: 'rules' };
  if (!llmAvailable())
    return {
      edits: [],
      engine: 'rules',
      note: 'No rule matched and no LLM is configured'
    };
  try {
    const j = (await llmJson(
      SYSTEM,
      `Knobs:\n${JSON.stringify(knobView(bank, 'en'))}\n\nSentence: ${utterance}`
    )) as { edits?: { path?: string; value?: unknown }[]; note?: string };
    const edits = (j.edits ?? [])
      .filter((e) => typeof e.path === 'string' && KNOBS.some((k) => k.path === e.path))
      .map((e) => ({ path: e.path as string, value: e.value }));
    return { edits, engine: 'llm', note: j.note };
  } catch (e) {
    return {
      edits: [],
      engine: 'llm',
      note: e instanceof Error ? e.message : String(e)
    };
  }
}
